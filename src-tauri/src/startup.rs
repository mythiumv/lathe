//! Startup manager: Run keys, startup folders and logon scheduled tasks.
//! Run-key and folder entries are toggled through Explorer's StartupApproved
//! values, the same mechanism Task Manager uses, so nothing is deleted.

use crate::sys::{RegValue, SystemOps};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub name: String,
    pub command: String,
    /// runKey | folder | task
    pub source: String,
    pub location: String,
    pub enabled: bool,
    /// low | medium | high, estimated from the executable size.
    pub impact: String,
    #[serde(default)]
    approved_path: String,
}

const APPROVED: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved";

fn exe_path(cmd: &str) -> PathBuf {
    let c = cmd.trim();
    let p = if let Some(rest) = c.strip_prefix('"') {
        rest.split('"').next().unwrap_or("")
    } else {
        let lower = c.to_ascii_lowercase();
        lower.find(".exe").map(|i| &c[..i + 4]).unwrap_or(c)
    };
    PathBuf::from(p)
}

fn impact(cmd: &str) -> String {
    let size = std::fs::metadata(exe_path(cmd))
        .map(|m| m.len())
        .unwrap_or(0);
    match size {
        s if s > 30 * 1024 * 1024 => "high",
        s if s > 5 * 1024 * 1024 => "medium",
        _ => "low",
    }
    .into()
}

fn approved_enabled(ops: &dyn SystemOps, key: &str, name: &str) -> bool {
    match ops.reg_get(key, name) {
        Ok(Some(RegValue::Binary(b))) => b.first().is_none_or(|v| v % 2 == 0),
        _ => true,
    }
}

pub fn list(ops: &dyn SystemOps) -> Vec<Entry> {
    let mut out = Vec::new();
    let runs = [
        (
            "HKCU",
            "Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            "Run",
        ),
        (
            "HKLM",
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
            "Run",
        ),
        (
            "HKLM",
            "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run",
            "Run32",
        ),
    ];
    for (hive, key, approved) in runs {
        let path = format!("{hive}\\{key}");
        let names = ops
            .run(&format!(
                "(Get-Item -LiteralPath 'Registry::{}').GetValueNames() -join \"`n\"",
                reg_ps(&path)
            ))
            .unwrap_or_default();
        for name in names.lines().map(str::trim).filter(|n| !n.is_empty()) {
            let command = match ops.reg_get(&path, name) {
                Ok(Some(RegValue::Sz(s) | RegValue::ExpandSz(s))) => s,
                _ => continue,
            };
            let ap = format!("{hive}\\{APPROVED}\\{approved}");
            out.push(Entry {
                id: format!("{path}|{name}"),
                name: name.into(),
                impact: impact(&command),
                command,
                source: "runKey".into(),
                location: path.clone(),
                enabled: approved_enabled(ops, &ap, name),
                approved_path: ap,
            });
        }
    }
    let folders = [
        (
            "HKCU",
            std::env::var("APPDATA").unwrap_or_default()
                + "\\Microsoft\\Windows\\Start Menu\\Programs\\Startup",
        ),
        (
            "HKLM",
            std::env::var("ProgramData").unwrap_or_default()
                + "\\Microsoft\\Windows\\Start Menu\\Programs\\Startup",
        ),
    ];
    for (hive, dir) in folders {
        let Ok(rd) = std::fs::read_dir(&dir) else {
            continue;
        };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.eq_ignore_ascii_case("desktop.ini") {
                continue;
            }
            let ap = format!("{hive}\\{APPROVED}\\StartupFolder");
            out.push(Entry {
                id: format!("{dir}|{name}"),
                command: e.path().to_string_lossy().into_owned(),
                impact: "low".into(),
                source: "folder".into(),
                location: dir.clone(),
                enabled: approved_enabled(ops, &ap, &name),
                name,
                approved_path: ap,
            });
        }
    }
    let tasks = ops
        .run(
            "Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\\Microsoft\\*' -and ($_.Triggers | Where-Object { $_.CimClass.CimClassName -in 'MSFT_TaskLogonTrigger','MSFT_TaskBootTrigger' }) } | \
             ForEach-Object { \"$($_.TaskPath)$($_.TaskName)|$($_.State)|$(($_.Actions | Select-Object -First 1).Execute)\" }",
        )
        .unwrap_or_default();
    for line in tasks.lines() {
        let mut parts = line.splitn(3, '|');
        let (Some(path), Some(state), cmd) =
            (parts.next(), parts.next(), parts.next().unwrap_or(""))
        else {
            continue;
        };
        out.push(Entry {
            id: format!("task|{path}"),
            name: path.rsplit('\\').next().unwrap_or(path).into(),
            impact: impact(cmd),
            command: cmd.into(),
            source: "task".into(),
            location: path.into(),
            enabled: state.trim() != "Disabled",
            approved_path: String::new(),
        });
    }
    out
}

fn reg_ps(path: &str) -> String {
    path.replacen("HKCU", "HKEY_CURRENT_USER", 1)
        .replacen("HKLM", "HKEY_LOCAL_MACHINE", 1)
        .replace('\'', "''")
}

pub fn set_enabled(ops: &dyn SystemOps, e: &Entry, enabled: bool) -> Result<(), String> {
    if e.source == "task" {
        return ops
            .task_set_enabled(&e.location, enabled)
            .map_err(|e| e.to_string());
    }
    // 12-byte StartupApproved record: 02 = enabled, 03 = disabled, then a FILETIME when disabled.
    let mut bytes = vec![if enabled { 2u8 } else { 3u8 }];
    bytes.extend_from_slice(&[0u8; 11]);
    if !enabled {
        let ft = (chrono::Utc::now().timestamp() as u64 + 11_644_473_600) * 10_000_000;
        bytes[4..12].copy_from_slice(&ft.to_le_bytes());
    }
    ops.reg_set(&e.approved_path, &e.name, &RegValue::Binary(bytes))
        .map_err(|e| e.to_string())
}
