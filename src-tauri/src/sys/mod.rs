//! System access abstraction. Every registry, service, scheduled task, Appx
//! and shell operation goes through [`SystemOps`] so the tweak engine can be
//! tested against [`mock::MockOps`].

pub mod mock;
#[cfg(windows)]
pub mod win;

use serde::{Deserialize, Serialize};

pub type Result<T> = std::result::Result<T, SysError>;

#[derive(Debug, thiserror::Error)]
pub enum SysError {
    #[error("{0}")]
    Msg(String),
    #[error("unsupported on this platform")]
    Unsupported,
}

impl SysError {
    pub fn msg(s: impl Into<String>) -> Self {
        SysError::Msg(s.into())
    }
}

/// A registry value with its type.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "lowercase")]
pub enum RegValue {
    Dword(u32),
    Qword(u64),
    Sz(String),
    ExpandSz(String),
    MultiSz(Vec<String>),
    Binary(Vec<u8>),
}

impl std::fmt::Display for RegValue {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            RegValue::Dword(v) => write!(f, "REG_DWORD {v}"),
            RegValue::Qword(v) => write!(f, "REG_QWORD {v}"),
            RegValue::Sz(v) => write!(f, "REG_SZ \"{v}\""),
            RegValue::ExpandSz(v) => write!(f, "REG_EXPAND_SZ \"{v}\""),
            RegValue::MultiSz(v) => write!(f, "REG_MULTI_SZ {v:?}"),
            RegValue::Binary(v) => write!(f, "REG_BINARY ({} bytes)", v.len()),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StartType {
    Boot,
    System,
    Auto,
    Delayed,
    Manual,
    Disabled,
}

impl StartType {
    pub fn sc_arg(self) -> &'static str {
        match self {
            StartType::Boot => "boot",
            StartType::System => "system",
            StartType::Auto => "auto",
            StartType::Delayed => "delayed-auto",
            StartType::Manual => "demand",
            StartType::Disabled => "disabled",
        }
    }
}

use crate::driver::{Setting, Vendor};

pub trait SystemOps: Send + Sync {
    /// Refresh any cached bulk state (task and Appx lists).
    fn refresh(&self) {}
    /// Warm caches before a detection pass. `run` may then answer these scripts from
    /// the cache (once each), so many small detections cost one process instead of many.
    fn prefetch(&self, _scripts: &[String]) {}
    fn reg_get(&self, path: &str, name: &str) -> Result<Option<RegValue>>;
    fn reg_set(&self, path: &str, name: &str, value: &RegValue) -> Result<()>;
    fn reg_delete(&self, path: &str, name: &str) -> Result<()>;
    fn reg_key_exists(&self, path: &str) -> Result<bool>;
    /// Names of the values directly under a key; empty when the key is missing.
    fn reg_value_names(&self, path: &str) -> Result<Vec<String>>;
    /// Delete a key only when it holds no values and no subkeys.
    fn reg_delete_key_if_empty(&self, path: &str) -> Result<bool>;
    fn service_start(&self, name: &str) -> Result<Option<StartType>>;
    fn service_set_start(&self, name: &str, start: StartType) -> Result<()>;
    /// `None` when the task does not exist.
    fn task_enabled(&self, path: &str) -> Result<Option<bool>>;
    fn task_set_enabled(&self, path: &str, enabled: bool) -> Result<()>;
    fn appx_installed(&self, package: &str) -> Result<bool>;
    fn appx_remove(&self, package: &str) -> Result<()>;
    fn appx_restore(&self, package: &str) -> Result<()>;
    /// `None` when the driver or the card does not offer the setting.
    fn driver_get(&self, vendor: Vendor, setting: &str) -> Result<Option<Setting>>;
    /// `None` goes back to the driver's own value.
    fn driver_set(&self, vendor: Vendor, setting: &str, value: Option<u32>) -> Result<()>;
    /// Run a PowerShell script and return trimmed stdout.
    fn run(&self, script: &str) -> Result<String>;
}

/// Split "HKLM\\Software\\X" into hive and subkey.
pub fn split_hive(path: &str) -> Result<(&str, &str)> {
    let (hive, rest) = path.split_once('\\').unwrap_or((path, ""));
    match hive {
        "HKLM" | "HKCU" | "HKCR" | "HKU" => Ok((hive, rest)),
        _ => Err(SysError::msg(format!("unknown registry hive in {path}"))),
    }
}

/// Parent key paths from the hive root down to `path` (exclusive of hive).
pub fn ancestors(path: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    for (i, part) in path.split('\\').enumerate() {
        if i > 0 {
            cur.push('\\');
        }
        cur.push_str(part);
        if i > 0 {
            out.push(cur.clone());
        }
    }
    out
}
