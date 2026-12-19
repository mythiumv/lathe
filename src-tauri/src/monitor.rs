//! Live system samples. CPU, memory, disk and network come from sysinfo;
//! NVIDIA GPU data from NVML; temperature from the ACPI thermal zone (WMI)
//! where the firmware exposes it. Missing sensors are reported as None.

use nvml_wrapper::{enum_wrappers::device::TemperatureSensor, Nvml};
use serde::Serialize;
use sysinfo::{Networks, ProcessesToUpdate, System};

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    pub cpu: f32,
    pub cores: Vec<f32>,
    pub mem_used: u64,
    pub mem_total: u64,
    pub disk_read: u64,
    pub disk_write: u64,
    pub net_rx: u64,
    pub net_tx: u64,
    pub gpu_name: Option<String>,
    pub gpu_util: Option<u32>,
    pub gpu_temp: Option<u32>,
    pub gpu_mem_used: Option<u64>,
    pub gpu_mem_total: Option<u64>,
    pub acpi_temp: Option<f32>,
    pub processes: usize,
    pub interval_ms: u64,
}

pub struct Monitor {
    sys: System,
    nets: Networks,
    nvml: Option<Nvml>,
    last: std::time::Instant,
    tick: u64,
    acpi: Option<f32>,
}

impl Default for Monitor {
    fn default() -> Self {
        Self::new()
    }
}

impl Monitor {
    pub fn new() -> Self {
        let mut sys = System::new();
        sys.refresh_cpu_usage();
        Monitor {
            sys,
            nets: Networks::new_with_refreshed_list(),
            nvml: Nvml::init().ok(),
            last: std::time::Instant::now(),
            tick: 0,
            acpi: None,
        }
    }

    pub fn sample(&mut self) -> Sample {
        let dt = self.last.elapsed().as_millis().max(1) as u64;
        self.last = std::time::Instant::now();
        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory();
        self.sys.refresh_processes(ProcessesToUpdate::All, true);
        self.nets.refresh(true);
        let (mut dr, mut dw) = (0, 0);
        for p in self.sys.processes().values() {
            let d = p.disk_usage();
            dr += d.read_bytes;
            dw += d.written_bytes;
        }
        let (mut rx, mut tx) = (0, 0);
        for n in self.nets.values() {
            rx += n.received();
            tx += n.transmitted();
        }
        let per_sec = |v: u64| v * 1000 / dt;
        let mut s = Sample {
            cpu: self.sys.global_cpu_usage(),
            cores: self.sys.cpus().iter().map(|c| c.cpu_usage()).collect(),
            mem_used: self.sys.used_memory(),
            mem_total: self.sys.total_memory(),
            disk_read: per_sec(dr),
            disk_write: per_sec(dw),
            net_rx: per_sec(rx),
            net_tx: per_sec(tx),
            processes: self.sys.processes().len(),
            interval_ms: dt,
            ..Default::default()
        };
        if let Some(dev) = self.nvml.as_ref().and_then(|n| n.device_by_index(0).ok()) {
            s.gpu_name = dev.name().ok();
            s.gpu_util = dev.utilization_rates().ok().map(|u| u.gpu);
            s.gpu_temp = dev.temperature(TemperatureSensor::Gpu).ok();
            if let Ok(m) = dev.memory_info() {
                s.gpu_mem_used = Some(m.used);
                s.gpu_mem_total = Some(m.total);
            }
        }
        // The thermal zone query is slow; refresh it every 5th sample.
        if self.tick % 5 == 0 {
            self.acpi = acpi_temp();
        }
        self.tick += 1;
        s.acpi_temp = self.acpi;
        s
    }
}

fn acpi_temp() -> Option<f32> {
    let con = wmi::WMIConnection::with_namespace_path("ROOT\\WMI").ok()?;
    let rows: Vec<std::collections::HashMap<String, wmi::Variant>> = con
        .raw_query("SELECT CurrentTemperature FROM MSAcpi_ThermalZoneTemperature")
        .ok()?;
    let k = rows
        .iter()
        .find_map(|r| match r.get("CurrentTemperature") {
            Some(wmi::Variant::UI4(v)) => Some(*v as f32),
            _ => None,
        })?;
    // Tenths of a Kelvin.
    let c = k / 10.0 - 273.15;
    (c > 0.0 && c < 125.0).then_some(c)
}
