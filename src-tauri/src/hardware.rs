//! Hardware and OS detection via the registry, WMI and sysinfo.

use crate::engine::Platform;
use crate::sys::{RegValue, SystemOps};
use serde::Serialize;
use std::collections::HashMap;
use wmi::{Variant, WMIConnection};

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Gpu {
    pub name: String,
    pub vendor: String,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Disk {
    pub model: String,
    pub kind: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Hardware {
    pub os_name: String,
    pub display_version: String,
    pub build: u32,
    pub ubr: u32,
    pub is_win11: bool,
    pub cpu_name: String,
    pub cpu_vendor: String,
    pub cores: usize,
    pub threads: usize,
    pub hybrid: bool,
    pub gpus: Vec<Gpu>,
    pub ram_bytes: u64,
    pub disks: Vec<Disk>,
    pub laptop: bool,
    pub has_battery: bool,
}

const CV: &str = "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion";

fn reg_str(ops: &dyn SystemOps, name: &str) -> String {
    match ops.reg_get(CV, name) {
        Ok(Some(RegValue::Sz(s))) => s,
        _ => String::new(),
    }
}

pub fn build_number(ops: &dyn SystemOps) -> (u32, u32) {
    let build = reg_str(ops, "CurrentBuildNumber").parse().unwrap_or(0);
    let ubr = match ops.reg_get(CV, "UBR") {
        Ok(Some(RegValue::Dword(v))) => v,
        _ => 0,
    };
    (build, ubr)
}

pub fn vendor_of(s: &str) -> String {
    let l = s.to_ascii_lowercase();
    if l.contains("nvidia") {
        "nvidia"
    } else if l.contains("amd")
        || l.contains("advanced micro")
        || l.contains("radeon")
        || l.contains("authenticamd")
    {
        "amd"
    } else if l.contains("intel") {
        "intel"
    } else {
        "other"
    }
    .into()
}

fn s(v: Option<&Variant>) -> String {
    match v {
        Some(Variant::String(s)) => s.clone(),
        _ => String::new(),
    }
}

fn num(v: Option<&Variant>) -> u64 {
    match v {
        Some(Variant::UI1(n)) => *n as u64,
        Some(Variant::UI2(n)) => *n as u64,
        Some(Variant::UI4(n)) => *n as u64,
        Some(Variant::UI8(n)) => *n,
        Some(Variant::I2(n)) => *n as u64,
        Some(Variant::I4(n)) => *n as u64,
        Some(Variant::I8(n)) => *n as u64,
        Some(Variant::String(s)) => s.parse().unwrap_or(0),
        _ => 0,
    }
}

type Rows = Vec<HashMap<String, Variant>>;

fn query(con: &WMIConnection, q: &str) -> Rows {
    con.raw_query(q).unwrap_or_default()
}

pub fn detect(ops: &dyn SystemOps) -> Hardware {
    let (build, ubr) = build_number(ops);
    let mut hw = Hardware {
        os_name: if build >= 22000 {
            "Windows 11".into()
        } else {
            "Windows 10".into()
        },
        display_version: reg_str(ops, "DisplayVersion"),
        build,
        ubr,
        is_win11: build >= 22000,
        ..Default::default()
    };
    let mut sys = sysinfo::System::new();
    sys.refresh_cpu_all();
    sys.refresh_memory();
    hw.ram_bytes = sys.total_memory();
    hw.threads = sys.cpus().len();
    hw.cores = sysinfo::System::physical_core_count().unwrap_or(hw.threads);
    if let Some(c) = sys.cpus().first() {
        hw.cpu_name = c.brand().trim().to_string();
        hw.cpu_vendor = vendor_of(c.vendor_id());
    }
    hw.hybrid = hw.cpu_vendor == "intel" && intel_hybrid(&hw.cpu_name);

    if let Ok(con) = WMIConnection::new() {
        for row in query(
            &con,
            "SELECT Name, AdapterCompatibility FROM Win32_VideoController",
        ) {
            let name = s(row.get("Name"));
            let compat = s(row.get("AdapterCompatibility"));
            if name.to_ascii_lowercase().contains("basic display")
                || name.to_ascii_lowercase().contains("remote")
            {
                continue;
            }
            hw.gpus.push(Gpu {
                vendor: vendor_of(&format!("{compat} {name}")),
                name,
            });
        }
        hw.has_battery = !query(&con, "SELECT Name FROM Win32_Battery").is_empty();
        let chassis = query(&con, "SELECT ChassisTypes FROM Win32_SystemEnclosure");
        let portable_types = [8u64, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32];
        let is_portable_chassis = chassis.iter().any(|r| match r.get("ChassisTypes") {
            Some(Variant::Array(a)) => a.iter().any(|v| portable_types.contains(&num(Some(v)))),
            _ => false,
        });
        hw.laptop = is_portable_chassis || hw.has_battery;
    }
    if let Ok(con) = WMIConnection::with_namespace_path("ROOT\\Microsoft\\Windows\\Storage") {
        for row in query(
            &con,
            "SELECT FriendlyName, MediaType, BusType, Size FROM MSFT_PhysicalDisk",
        ) {
            let kind = match (num(row.get("BusType")), num(row.get("MediaType"))) {
                (17, _) => "NVMe SSD",
                (_, 4) => "SSD",
                (_, 3) => "HDD",
                _ => "Unknown",
            };
            hw.disks.push(Disk {
                model: s(row.get("FriendlyName")),
                kind: kind.into(),
                size: num(row.get("Size")),
            });
        }
    }
    hw
}

/// Intel Core 12th gen and later, and Core Ultra, use P-cores and E-cores.
pub fn intel_hybrid(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    if n.contains("core ultra") {
        return true;
    }
    // Model numbers like i7-12700K, i5-1340P: the generation is the leading digits.
    n.split_whitespace()
        .filter_map(|w| w.split_once('-'))
        .any(|(fam, model)| {
            matches!(fam, "i3" | "i5" | "i7" | "i9")
                && model
                    .get(..2)
                    .and_then(|g| g.parse::<u32>().ok())
                    .is_some_and(|g| g >= 12)
        })
}

pub fn platform(hw: &Hardware) -> Platform {
    Platform {
        build: hw.build,
        cpu_vendor: hw.cpu_vendor.clone(),
        gpu_vendors: hw.gpus.iter().map(|g| g.vendor.clone()).collect(),
        laptop: hw.laptop,
    }
}
