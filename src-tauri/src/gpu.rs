//! GPU usage from the Windows performance counters, for cards without NVML.
//! These are the counters Task Manager uses, and they work for every vendor.

use std::collections::HashMap;
use windows::core::{w, PCWSTR};
use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1};
use windows::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW,
    PdhOpenQueryW, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY,
    PDH_MORE_DATA,
};

/// Less dedicated memory than this means graphics built into the processor.
const INTEGRATED: u64 = 1 << 30;
const MICROSOFT: u32 = 0x1414;

#[derive(Debug, Clone, PartialEq)]
struct Adapter {
    name: String,
    /// The adapter's ID as the counters spell it.
    luid: String,
    vendor: u32,
    dedicated: u64,
    shared: u64,
}

#[derive(Debug, Default, PartialEq)]
pub struct Usage {
    pub name: String,
    pub util: Option<u32>,
    pub mem_used: Option<u64>,
    pub mem_total: u64,
}

pub struct Counters {
    adapter: Adapter,
    query: PDH_HQUERY,
    engines: PDH_HCOUNTER,
    memory: PDH_HCOUNTER,
}

// The handles are only used through &mut self or on drop.
unsafe impl Send for Counters {}

impl Counters {
    /// None without a real graphics card or when the counters are missing.
    pub fn open() -> Option<Self> {
        let adapter = pick(adapters())?;
        let memory = if adapter.dedicated < INTEGRATED {
            w!("\\GPU Adapter Memory(*)\\Shared Usage")
        } else {
            w!("\\GPU Adapter Memory(*)\\Dedicated Usage")
        };
        let mut c = Counters {
            adapter,
            query: PDH_HQUERY::default(),
            engines: PDH_HCOUNTER::default(),
            memory: PDH_HCOUNTER::default(),
        };
        unsafe {
            if PdhOpenQueryW(PCWSTR::null(), 0, &mut c.query) != 0 {
                return None;
            }
            let engines = w!("\\GPU Engine(*)\\Utilization Percentage");
            // On failure, dropping `c` closes the query.
            if PdhAddEnglishCounterW(c.query, engines, 0, &mut c.engines) != 0
                || PdhAddEnglishCounterW(c.query, memory, 0, &mut c.memory) != 0
            {
                return None;
            }
            // Usage is a rate, so the first sample needs something to compare with.
            PdhCollectQueryData(c.query);
        }
        Some(c)
    }

    pub fn sample(&mut self) -> Usage {
        let a = &self.adapter;
        let mut u = Usage {
            name: a.name.clone(),
            mem_total: if a.dedicated < INTEGRATED {
                a.shared
            } else {
                a.dedicated
            },
            ..Default::default()
        };
        if unsafe { PdhCollectQueryData(self.query) } == 0 {
            u.util = busiest(&values(self.engines), &a.luid);
            let mem: Vec<f64> = values(self.memory)
                .into_iter()
                .filter(|(name, _)| name.contains(&a.luid))
                .map(|(_, v)| v)
                .collect();
            u.mem_used = (!mem.is_empty()).then(|| mem.iter().sum::<f64>() as u64);
        }
        u
    }
}

impl Drop for Counters {
    fn drop(&mut self) {
        unsafe { PdhCloseQuery(self.query) };
    }
}

fn adapters() -> Vec<Adapter> {
    let mut out = Vec::new();
    unsafe {
        let Ok(factory) = CreateDXGIFactory1::<IDXGIFactory1>() else {
            return out;
        };
        let mut i = 0;
        while let Ok(a) = factory.EnumAdapters1(i) {
            i += 1;
            let Ok(d) = a.GetDesc1() else { continue };
            let end = d.Description.iter().position(|c| *c == 0);
            out.push(Adapter {
                name: String::from_utf16_lossy(&d.Description[..end.unwrap_or(128)]),
                luid: format!(
                    "luid_0x{:08X}_0x{:08X}_",
                    d.AdapterLuid.HighPart, d.AdapterLuid.LowPart
                ),
                vendor: d.VendorId,
                dedicated: d.DedicatedVideoMemory as u64,
                shared: d.SharedSystemMemory as u64,
            });
        }
    }
    out
}

/// The card with the most memory of its own. Skips Microsoft's software renderer.
fn pick(list: Vec<Adapter>) -> Option<Adapter> {
    list.into_iter()
        .filter(|a| a.vendor != MICROSOFT)
        .max_by_key(|a| a.dedicated)
}

/// Each engine's load is the sum over all programs; the card's is that of its
/// busiest engine, as in Task Manager. Names look like
/// `pid_1234_luid_0x00000000_0x0000C668_phys_0_eng_3_engtype_3D`.
fn busiest(values: &[(String, f64)], luid: &str) -> Option<u32> {
    let mut engines = HashMap::<&str, f64>::new();
    for (name, v) in values {
        if let Some(i) = name.find(luid) {
            *engines.entry(&name[i..]).or_default() += v;
        }
    }
    let max = engines.into_values().reduce(f64::max)?;
    Some(max.round().clamp(0.0, 100.0) as u32)
}

/// Every instance of a wildcard counter with its value.
fn values(counter: PDH_HCOUNTER) -> Vec<(String, f64)> {
    let (mut size, mut count) = (0u32, 0u32);
    unsafe {
        let r = PdhGetFormattedCounterArrayW(counter, PDH_FMT_DOUBLE, &mut size, &mut count, None);
        if r != PDH_MORE_DATA {
            return vec![];
        }
        // The names are stored behind the items, in the same buffer.
        let item = std::mem::size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>();
        let mut buf = Vec::<PDH_FMT_COUNTERVALUE_ITEM_W>::with_capacity(size as usize / item + 1);
        let p = buf.as_mut_ptr();
        if PdhGetFormattedCounterArrayW(counter, PDH_FMT_DOUBLE, &mut size, &mut count, Some(p))
            != 0
        {
            return vec![];
        }
        std::slice::from_raw_parts(p, count as usize)
            .iter()
            .filter(|i| i.FmtValue.CStatus == 0)
            .filter_map(|i| Some((i.szName.to_string().ok()?, i.FmtValue.Anonymous.doubleValue)))
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usage_is_that_of_the_busiest_engine() {
        let v = [
            ("pid_1_luid_0xA_0xB_phys_0_eng_0_engtype_3D", 20.0),
            ("pid_2_luid_0xA_0xB_phys_0_eng_0_engtype_3D", 15.4),
            ("pid_1_luid_0xA_0xB_phys_0_eng_1_engtype_Copy", 30.0),
            ("pid_1_luid_0xA_0xC_phys_0_eng_0_engtype_3D", 99.0),
        ]
        .map(|(n, v)| (n.to_string(), v));
        assert_eq!(busiest(&v, "luid_0xA_0xB_"), Some(35));
        assert_eq!(busiest(&v, "luid_0xA_0xD_"), None);
    }

    #[test]
    fn picks_the_card_with_its_own_memory() {
        let a = |name: &str, vendor, dedicated| Adapter {
            name: name.into(),
            luid: String::new(),
            vendor,
            dedicated,
            shared: 1,
        };
        let list = vec![
            a("Intel UHD", 0x8086, 1 << 27),
            a("Radeon RX 7800 XT", 0x1002, 16 << 30),
            a("Basic Render", MICROSOFT, 64 << 30),
        ];
        assert_eq!(pick(list).unwrap().name, "Radeon RX 7800 XT");
        assert_eq!(pick(vec![a("Basic Render", MICROSOFT, 0)]), None);
    }

    /// Runs on any PC with a graphics card; virtual machines have none.
    #[test]
    fn reads_the_real_counters() {
        let Some(mut c) = Counters::open() else {
            return;
        };
        std::thread::sleep(std::time::Duration::from_millis(300));
        let u = c.sample();
        println!("{u:?}");
        assert!(!u.name.is_empty() && u.util.is_none_or(|v| v <= 100));
        assert!(u.mem_used.is_none_or(|m| m <= u.mem_total));
    }
}
