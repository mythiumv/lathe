//! Real Windows implementation of [`SystemOps`].

use super::*;
use base64::Engine;
use std::collections::HashMap;
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::Mutex;
use winreg::enums::*;
use winreg::RegKey;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Default)]
pub struct WinOps {
    tasks: Mutex<Option<HashMap<String, bool>>>,
    appx: Mutex<Option<Vec<String>>>,
    /// Results of prefetched detection scripts, consumed by `run`.
    runs: Mutex<HashMap<String, std::result::Result<String, String>>>,
}

impl WinOps {
    pub fn new() -> Self {
        Self::default()
    }

    fn root(hive: &str) -> RegKey {
        RegKey::predef(match hive {
            "HKLM" => HKEY_LOCAL_MACHINE,
            "HKCU" => HKEY_CURRENT_USER,
            "HKCR" => HKEY_CLASSES_ROOT,
            _ => HKEY_USERS,
        })
    }

    fn open(path: &str, write: bool) -> Result<Option<RegKey>> {
        let (hive, sub) = split_hive(path)?;
        let flags = if write { KEY_ALL_ACCESS } else { KEY_READ } | KEY_WOW64_64KEY;
        match Self::root(hive).open_subkey_with_flags(sub, flags) {
            Ok(k) => Ok(Some(k)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(SysError::msg(format!("open {path}: {e}"))),
        }
    }

    fn load_tasks(&self) -> Result<HashMap<String, bool>> {
        let out = self.run(
            "Get-ScheduledTask | ForEach-Object { \"$($_.TaskPath)$($_.TaskName)|$($_.State)\" }",
        )?;
        Ok(out
            .lines()
            .filter_map(|l| l.rsplit_once('|'))
            .map(|(p, s)| (p.to_ascii_lowercase(), s.trim() != "Disabled"))
            .collect())
    }

    /// Run many scripts in one PowerShell process. Each gets its own try/catch so
    /// one failure does not affect the others.
    fn run_batch(&self, scripts: &[String]) -> Vec<std::result::Result<String, String>> {
        std::thread::scope(|s| {
            let parts: Vec<_> = split_scripts(scripts)
                .into_iter()
                .map(|part| s.spawn(|| self.run_part(part)))
                .collect();
            parts
                .into_iter()
                .flat_map(|p| p.join().expect("detection thread"))
                .collect()
        })
    }

    fn run_part(&self, scripts: &[String]) -> Vec<std::result::Result<String, String>> {
        let mut body = String::new();
        for (i, sc) in scripts.iter().enumerate() {
            body.push_str(&format!(
                "try {{ $ErrorActionPreference='Stop'; $r = (& {{ {sc}\n }}) | Out-String; \"@@L{i}@@OK$($r.Trim())\" }} catch {{ \"@@L{i}@@ER$($_.Exception.Message)\" }}\n"
            ));
        }
        match self.exec(&body) {
            Ok(text) => parse_batch(&text, scripts.len()),
            Err(e) => vec![Err(e.to_string()); scripts.len()],
        }
    }

    fn exec(&self, script: &str) -> Result<String> {
        // Windows PowerShell writes the OEM code page by default, which garbles names like "é".
        let wide: Vec<u8> = format!("{UTF8_OUTPUT}{script}")
            .encode_utf16()
            .flat_map(|c| c.to_le_bytes())
            .collect();
        let enc = base64::engine::general_purpose::STANDARD.encode(wide);
        let out = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-EncodedCommand",
                &enc,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| SysError::msg(e.to_string()))?;
        if out.status.success() {
            Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
        } else {
            Err(SysError::msg(ps_error(&String::from_utf8_lossy(
                &out.stderr,
            ))))
        }
    }

    fn load_appx(&self) -> Result<Vec<String>> {
        let out = self.run("Get-AppxPackage | ForEach-Object { $_.Name }")?;
        Ok(out.lines().map(|l| l.trim().to_ascii_lowercase()).collect())
    }
}

const UTF8_OUTPUT: &str =
    "try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch {}\n";

/// Script characters per PowerShell process. Encoding turns 1 into 2.7, and
/// Windows allows 32,767 for a whole command line.
const PART_CHARS: usize = 10_500;
/// What `run_part` wraps around each script.
const WRAP_CHARS: usize = 160;

/// Split scripts, in order, into groups that each fit on one command line.
fn split_scripts(scripts: &[String]) -> Vec<&[String]> {
    let mut parts = vec![];
    let (mut start, mut size) = (0, 0);
    for (i, sc) in scripts.iter().enumerate() {
        let len = sc.encode_utf16().count() + WRAP_CHARS;
        if i > start && size + len > PART_CHARS {
            parts.push(&scripts[start..i]);
            (start, size) = (i, 0);
        }
        size += len;
    }
    parts.push(&scripts[start..]);
    parts
}

#[cfg(test)]
#[test]
fn many_detections_run_in_order_and_keep_accents() {
    // Far more than one command line can hold.
    let scripts: Vec<String> = (0..60)
        .map(|i| format!("# {}\n'é{i}'", "x".repeat(600)))
        .collect();
    assert!(split_scripts(&scripts).len() > 3);
    let want: Vec<_> = (0..60).map(|i| Ok(format!("é{i}"))).collect();
    assert_eq!(WinOps::new().run_batch(&scripts), want);
}

/// Split `@@L<i>@@OK<value>` / `@@L<i>@@ER<message>` records produced by `run_batch`.
fn parse_batch(text: &str, n: usize) -> Vec<std::result::Result<String, String>> {
    let mut out = vec![Err("no result".to_string()); n];
    for part in text.split("@@L").skip(1) {
        let Some((idx, rest)) = part.split_once("@@") else {
            continue;
        };
        let (Ok(i), Some(tag)) = (idx.parse::<usize>(), rest.get(..2)) else {
            continue;
        };
        if let Some(slot) = out.get_mut(i) {
            let val = rest[2..].trim().to_string();
            *slot = if tag == "OK" { Ok(val) } else { Err(val) };
        }
    }
    out
}

#[cfg(test)]
#[test]
fn parse_batch_maps_results_by_index() {
    let r = parse_batch("@@L1@@ERdenied\r\n@@L0@@OKTrue\r\n@@L9@@OKx", 3);
    assert_eq!(r[0], Ok("True".into()));
    assert_eq!(r[1], Err("denied".into()));
    assert!(r[2].is_err());
}

fn utf16_bytes(s: &str) -> Vec<u8> {
    s.encode_utf16()
        .chain(std::iter::once(0))
        .flat_map(|c| c.to_le_bytes())
        .collect()
}

fn from_utf16(bytes: &[u8]) -> String {
    let w: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .collect();
    String::from_utf16_lossy(&w)
        .trim_end_matches('\0')
        .to_string()
}

/// PowerShell writes errors as CLIXML when stderr is redirected; extract the text.
fn ps_error(stderr: &str) -> String {
    let mut msg = String::new();
    let mut rest = stderr;
    const TAG: &str = "<S S=\"Error\">";
    while let Some(i) = rest.find(TAG) {
        rest = &rest[i + TAG.len()..];
        let end = rest.find("</S>").unwrap_or(rest.len());
        msg.push_str(&rest[..end]);
        rest = &rest[end..];
    }
    let msg = if msg.is_empty() {
        stderr.trim().to_string()
    } else {
        msg.replace("_x000D__x000A_", " ")
    };
    let msg = msg.split_whitespace().collect::<Vec<_>>().join(" ");
    if msg.is_empty() {
        "command failed".into()
    } else {
        msg.chars().take(400).collect()
    }
}

fn sc(args: &[&str]) -> Result<()> {
    let out = Command::new("sc.exe")
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| SysError::msg(e.to_string()))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(SysError::msg(
            String::from_utf8_lossy(&out.stdout).trim().to_string(),
        ))
    }
}

impl SystemOps for WinOps {
    fn refresh(&self) {
        *self.tasks.lock().unwrap() = None;
        *self.appx.lock().unwrap() = None;
        self.runs.lock().unwrap().clear();
    }

    fn prefetch(&self, scripts: &[String]) {
        std::thread::scope(|s| {
            s.spawn(|| {
                if let Ok(t) = self.load_tasks() {
                    *self.tasks.lock().unwrap() = Some(t);
                }
            });
            s.spawn(|| {
                if let Ok(a) = self.load_appx() {
                    *self.appx.lock().unwrap() = Some(a);
                }
            });
            if !scripts.is_empty() {
                let results = self.run_batch(scripts);
                let mut runs = self.runs.lock().unwrap();
                for (sc, r) in scripts.iter().zip(results) {
                    runs.insert(sc.clone(), r);
                }
            }
        });
    }

    fn driver_get(&self, vendor: Vendor, setting: &str) -> Result<Option<Setting>> {
        crate::driver::get(vendor, setting)
    }
    fn driver_set(&self, vendor: Vendor, setting: &str, value: Option<u32>) -> Result<()> {
        crate::driver::set(vendor, setting, value)
    }

    fn reg_get(&self, path: &str, name: &str) -> Result<Option<RegValue>> {
        let Some(key) = Self::open(path, false)? else {
            return Ok(None);
        };
        let raw = match key.get_raw_value(name) {
            Ok(r) => r,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(SysError::msg(e.to_string())),
        };
        let b: &[u8] = &raw.bytes;
        Ok(Some(match raw.vtype {
            REG_DWORD if b.len() >= 4 => {
                RegValue::Dword(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
            }
            REG_QWORD if b.len() >= 8 => {
                let mut a = [0u8; 8];
                a.copy_from_slice(&b[..8]);
                RegValue::Qword(u64::from_le_bytes(a))
            }
            REG_SZ => RegValue::Sz(from_utf16(b)),
            REG_EXPAND_SZ => RegValue::ExpandSz(from_utf16(b)),
            REG_MULTI_SZ => RegValue::MultiSz(
                from_utf16(b)
                    .split('\0')
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .collect(),
            ),
            _ => RegValue::Binary(b.to_vec()),
        }))
    }

    fn reg_set(&self, path: &str, name: &str, value: &RegValue) -> Result<()> {
        let (hive, sub) = split_hive(path)?;
        let (key, _) = Self::root(hive)
            .create_subkey_with_flags(sub, KEY_ALL_ACCESS | KEY_WOW64_64KEY)
            .map_err(|e| SysError::msg(format!("create {path}: {e}")))?;
        let r = match value {
            RegValue::Dword(v) => key.set_value(name, v),
            RegValue::Qword(v) => key.set_value(name, v),
            RegValue::Sz(v) => key.set_value(name, v),
            RegValue::MultiSz(v) => key.set_value(name, v),
            RegValue::ExpandSz(v) => key.set_raw_value(
                name,
                &winreg::RegValue {
                    bytes: utf16_bytes(v),
                    vtype: REG_EXPAND_SZ,
                },
            ),
            RegValue::Binary(v) => key.set_raw_value(
                name,
                &winreg::RegValue {
                    bytes: v.clone(),
                    vtype: REG_BINARY,
                },
            ),
        };
        r.map_err(|e| SysError::msg(format!("set {path}\\{name}: {e}")))
    }

    fn reg_delete(&self, path: &str, name: &str) -> Result<()> {
        let Some(key) = Self::open(path, true)? else {
            return Ok(());
        };
        match key.delete_value(name) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(SysError::msg(format!("delete {path}\\{name}: {e}"))),
        }
    }

    fn reg_value_names(&self, path: &str) -> Result<Vec<String>> {
        let Some(key) = Self::open(path, false)? else {
            return Ok(Vec::new());
        };
        Ok(key
            .enum_values()
            .filter_map(|v| v.ok().map(|(name, _)| name))
            .collect())
    }
    fn reg_key_exists(&self, path: &str) -> Result<bool> {
        Ok(Self::open(path, false)?.is_some())
    }

    fn reg_delete_key_if_empty(&self, path: &str) -> Result<bool> {
        let Some(key) = Self::open(path, false)? else {
            return Ok(false);
        };
        let info = key.query_info().map_err(|e| SysError::msg(e.to_string()))?;
        if info.values > 0 || info.sub_keys > 0 {
            return Ok(false);
        }
        drop(key);
        let (hive, sub) = split_hive(path)?;
        Self::root(hive)
            .delete_subkey_with_flags(sub, KEY_WOW64_64KEY)
            .map(|_| true)
            .map_err(|e| SysError::msg(format!("delete key {path}: {e}")))
    }

    fn service_start(&self, name: &str) -> Result<Option<StartType>> {
        let path = format!("HKLM\\SYSTEM\\CurrentControlSet\\Services\\{name}");
        let Some(RegValue::Dword(start)) = self.reg_get(&path, "Start")? else {
            return Ok(None);
        };
        let delayed = matches!(
            self.reg_get(&path, "DelayedAutostart")?,
            Some(RegValue::Dword(1))
        );
        Ok(Some(match start {
            0 => StartType::Boot,
            1 => StartType::System,
            2 if delayed => StartType::Delayed,
            2 => StartType::Auto,
            3 => StartType::Manual,
            _ => StartType::Disabled,
        }))
    }

    fn service_set_start(&self, name: &str, start: StartType) -> Result<()> {
        if sc(&["config", name, "start=", start.sc_arg()]).is_ok() {
            return Ok(());
        }
        // Some services refuse SCM changes but accept the registry value (effective after reboot).
        let path = format!("HKLM\\SYSTEM\\CurrentControlSet\\Services\\{name}");
        let v = match start {
            StartType::Boot => 0,
            StartType::System => 1,
            StartType::Auto | StartType::Delayed => 2,
            StartType::Manual => 3,
            StartType::Disabled => 4,
        };
        self.reg_set(&path, "Start", &RegValue::Dword(v))?;
        if matches!(start, StartType::Delayed | StartType::Auto) {
            let d = u32::from(start == StartType::Delayed);
            self.reg_set(&path, "DelayedAutostart", &RegValue::Dword(d))?;
        }
        Ok(())
    }

    fn task_enabled(&self, path: &str) -> Result<Option<bool>> {
        let mut cache = self.tasks.lock().unwrap();
        if cache.is_none() {
            *cache = Some(self.load_tasks()?);
        }
        Ok(cache
            .as_ref()
            .unwrap()
            .get(&path.to_ascii_lowercase())
            .copied())
    }

    fn task_set_enabled(&self, path: &str, enabled: bool) -> Result<()> {
        let flag = if enabled { "/Enable" } else { "/Disable" };
        let out = Command::new("schtasks.exe")
            .args(["/Change", "/TN", path, flag])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| SysError::msg(e.to_string()))?;
        *self.tasks.lock().unwrap() = None;
        if out.status.success() {
            Ok(())
        } else {
            Err(SysError::msg(
                String::from_utf8_lossy(&out.stderr).trim().to_string(),
            ))
        }
    }

    fn appx_installed(&self, package: &str) -> Result<bool> {
        let mut cache = self.appx.lock().unwrap();
        if cache.is_none() {
            *cache = Some(self.load_appx()?);
        }
        Ok(cache
            .as_ref()
            .unwrap()
            .contains(&package.to_ascii_lowercase()))
    }

    fn appx_remove(&self, package: &str) -> Result<()> {
        *self.appx.lock().unwrap() = None;
        self.run(&format!(
            "Get-AppxPackage -Name '{package}' | Remove-AppxPackage -ErrorAction Stop"
        ))
        .map(|_| ())
    }

    fn appx_restore(&self, package: &str) -> Result<()> {
        *self.appx.lock().unwrap() = None;
        // Works while the package is still staged or provisioned for the machine.
        let script = format!(
            "$p = Get-AppxPackage -AllUsers -Name '{package}' | Select-Object -First 1; \
             if (-not $p) {{ throw 'Package files are no longer on this PC. Reinstall it from the Microsoft Store.' }}; \
             Add-AppxPackage -DisableDevelopmentMode -Register (Join-Path $p.InstallLocation 'AppxManifest.xml') -ErrorAction Stop"
        );
        self.run(&script).map(|_| ())
    }

    fn run(&self, script: &str) -> Result<String> {
        if let Some(r) = self.runs.lock().unwrap().remove(script) {
            return r.map_err(SysError::msg);
        }
        self.exec(script)
    }
}
