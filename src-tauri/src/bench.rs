//! A lightweight, repeatable system snapshot for before/after comparison.

use crate::sys::SystemOps;
use serde_json::{json, Value};
use std::io::{Read, Seek, SeekFrom, Write};
use std::time::Instant;
use sysinfo::{ProcessesToUpdate, System};

/// Average latency (ms) of 256 synchronous 4 KiB write+flush and read ops.
fn disk_latency_ms(dir: &std::path::Path) -> Option<f64> {
    let p = dir.join("lathe-bench.tmp");
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .truncate(true)
        .open(&p)
        .ok()?;
    let block = [0x5Au8; 4096];
    let mut buf = [0u8; 4096];
    let start = Instant::now();
    let n = 256u64;
    for i in 0..n {
        let off = (i * 7919 % 1024) * 4096;
        f.seek(SeekFrom::Start(off)).ok()?;
        f.write_all(&block).ok()?;
        f.sync_data().ok()?;
        f.seek(SeekFrom::Start(off)).ok()?;
        f.read_exact(&mut buf).ok()?;
    }
    let ms = start.elapsed().as_secs_f64() * 1000.0 / n as f64;
    drop(f);
    let _ = std::fs::remove_file(p);
    Some((ms * 1000.0).round() / 1000.0)
}

fn num(ops: &dyn SystemOps, script: &str) -> Option<f64> {
    ops.run(script).ok()?.trim().parse().ok()
}

pub fn run(
    ops: &dyn SystemOps,
    data_dir: &std::path::Path,
    startup_items: usize,
    progress: impl Fn(u32),
) -> Value {
    let mut sys = System::new();
    sys.refresh_cpu_usage();
    let mut samples = Vec::new();
    for i in 0..10 {
        std::thread::sleep(std::time::Duration::from_millis(500));
        sys.refresh_cpu_usage();
        samples.push(sys.global_cpu_usage() as f64);
        progress(i * 6);
    }
    let cpu = samples.iter().sum::<f64>() / samples.len() as f64;
    sys.refresh_memory();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    progress(65);
    let services = num(
        ops,
        "(Get-Service | Where-Object Status -eq 'Running').Count",
    );
    progress(75);
    let boot = num(
        ops,
        "$e = Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-Diagnostics-Performance/Operational'; Id=100} -MaxEvents 1 -ErrorAction SilentlyContinue; \
         if ($e) { (([xml]$e.ToXml()).Event.EventData.Data | Where-Object Name -eq 'BootTime').'#text' }",
    );
    progress(85);
    let disk = disk_latency_ms(data_dir);
    progress(100);
    json!({
        "ts": chrono::Utc::now().to_rfc3339(),
        "bootMs": boot,
        "idleRamBytes": sys.used_memory(),
        "processes": sys.processes().len(),
        "services": services,
        "backgroundCpu": (cpu * 10.0).round() / 10.0,
        "diskLatencyMs": disk,
        "startupItems": startup_items,
    })
}
