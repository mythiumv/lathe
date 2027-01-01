//! Data-driven tweak engine: catalog types, detection, apply, revert and plan.

#[cfg(test)]
mod tests;

use crate::driver::{Setting, Vendor};
use crate::sys::{ancestors, RegValue, StartType, SysError, SystemOps};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Risk {
    Safe,
    Moderate,
    Advanced,
    Dangerous,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Reboot {
    #[default]
    None,
    Explorer,
    Signout,
    Reboot,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OsReq {
    pub win10: bool,
    pub win11: bool,
    #[serde(default)]
    pub min_build: Option<u32>,
    #[serde(default)]
    pub max_build: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct HwReq {
    #[serde(default)]
    pub cpu: Option<String>,
    #[serde(default)]
    pub gpu: Option<String>,
    #[serde(default)]
    pub chassis: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Action {
    /// Set a registry value (`set`), or delete it when `set` is null.
    /// `default` is the Windows default used when no recorded state exists.
    Reg {
        path: String,
        name: String,
        set: Option<RegValue>,
        #[serde(default)]
        default: Option<RegValue>,
    },
    Service {
        name: String,
        start: StartType,
        #[serde(default)]
        default: Option<StartType>,
    },
    Task {
        path: String,
        enabled: bool,
    },
    Appx {
        package: String,
    },
    /// A graphics driver setting. `default` is null when the driver can reset it.
    Driver {
        vendor: Vendor,
        setting: String,
        value: u32,
        default: Option<u32>,
    },
    /// A PowerShell command pair. `detect` prints True/1 when applied.
    /// `capture` runs before apply; its output replaces `{prev}` in `revert`
    /// (or `default` is used when nothing was captured).
    Cmd {
        apply: String,
        revert: String,
        #[serde(default)]
        detect: Option<String>,
        #[serde(default)]
        capture: Option<String>,
        #[serde(default)]
        default: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tweak {
    pub id: String,
    pub category: String,
    pub risk: Risk,
    pub os: OsReq,
    #[serde(default)]
    pub hw: Option<HwReq>,
    #[serde(default)]
    pub reboot: Reboot,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub goals: Vec<String>,
    pub verified: String,
    #[serde(default)]
    pub recommended: bool,
    #[serde(default)]
    pub vendor_tool: Option<String>,
    /// Tweaks in the same group replace each other, such as power plans.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
    pub actions: Vec<Action>,
}

/// Facts used for gating.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Platform {
    pub build: u32,
    pub cpu_vendor: String,
    pub gpu_vendors: Vec<String>,
    pub laptop: bool,
}

impl Platform {
    pub fn is_win11(&self) -> bool {
        self.build >= 22000
    }
}

impl Tweak {
    pub fn os_ok(&self, p: &Platform) -> bool {
        let family = if p.is_win11() {
            self.os.win11
        } else {
            self.os.win10
        };
        family
            && self.os.min_build.is_none_or(|b| p.build >= b)
            && self.os.max_build.is_none_or(|b| p.build <= b)
    }

    pub fn hw_ok(&self, p: &Platform) -> bool {
        let Some(hw) = &self.hw else { return true };
        hw.cpu
            .as_ref()
            .is_none_or(|c| p.cpu_vendor.eq_ignore_ascii_case(c))
            && hw
                .gpu
                .as_ref()
                .is_none_or(|g| p.gpu_vendors.iter().any(|v| v.eq_ignore_ascii_case(g)))
            && hw
                .chassis
                .as_ref()
                .is_none_or(|c| (c == "laptop") == p.laptop)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TweakState {
    Applied,
    NotApplied,
    Partial,
    Unavailable,
    Unknown,
}

/// The state recorded before an action ran, used for an exact revert.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Prev {
    Reg {
        value: Option<RegValue>,
        created_from: Option<String>,
    },
    Service {
        start: Option<StartType>,
    },
    Task {
        enabled: Option<bool>,
    },
    Appx {
        installed: bool,
    },
    Driver {
        present: bool,
        /// None when the driver used its own value.
        value: Option<u32>,
    },
    Cmd {
        #[serde(default)]
        captured: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub target: String,
    pub from: String,
    pub to: String,
}

pub type Result<T> = std::result::Result<T, SysError>;

fn truthy(s: &str) -> bool {
    matches!(s.trim().to_ascii_lowercase().as_str(), "1" | "true")
}

fn show(v: &Option<RegValue>) -> String {
    v.as_ref()
        .map_or_else(|| "(not set)".to_string(), |v| v.to_string())
}

/// Per-action applied state; `None` when not applicable or not detectable.
fn detect_action(ops: &dyn SystemOps, a: &Action, recorded: bool) -> Result<Option<bool>> {
    Ok(match a {
        Action::Reg {
            path, name, set, ..
        } => Some(ops.reg_get(path, name)? == *set),
        Action::Service { name, start, .. } => ops.service_start(name)?.map(|s| s == *start),
        Action::Task { path, enabled } => ops.task_enabled(path)?.map(|e| e == *enabled),
        Action::Appx { package } => {
            let installed = ops.appx_installed(package)?;
            if installed {
                Some(false)
            } else if recorded {
                Some(true)
            } else {
                None
            }
        }
        Action::Driver {
            vendor,
            setting,
            value,
            ..
        } => ops
            .driver_get(*vendor, setting)?
            .map(|s| s.value == Some(*value)),
        Action::Cmd { detect, .. } => match detect {
            Some(script) => Some(truthy(&ops.run(script)?)),
            None => None,
        },
    })
}

pub fn detect(ops: &dyn SystemOps, t: &Tweak, recorded: bool) -> TweakState {
    let mut states = Vec::new();
    for a in &t.actions {
        match detect_action(ops, a, recorded) {
            Ok(Some(s)) => states.push(s),
            Ok(None) => {}
            Err(_) => return TweakState::Unknown,
        }
    }
    if states.is_empty() {
        return if recorded {
            TweakState::Applied
        } else if t.actions.iter().any(|a| matches!(a, Action::Cmd { .. })) {
            TweakState::NotApplied
        } else {
            TweakState::Unavailable
        };
    }
    match (states.iter().all(|s| *s), states.iter().any(|s| *s)) {
        (true, _) => TweakState::Applied,
        (false, false) => TweakState::NotApplied,
        _ => TweakState::Partial,
    }
}

/// The scripts `detect` runs, for `SystemOps::prefetch`.
pub fn detect_scripts<'a>(tweaks: impl Iterator<Item = &'a Tweak>) -> Vec<String> {
    tweaks
        .flat_map(|t| &t.actions)
        .filter_map(|a| match a {
            Action::Cmd {
                detect: Some(d), ..
            } => Some(d.clone()),
            _ => None,
        })
        .collect()
}

fn capture(ops: &dyn SystemOps, a: &Action) -> Result<Prev> {
    Ok(match a {
        Action::Reg { path, name, .. } => {
            let value = ops.reg_get(path, name)?;
            let mut created_from = None;
            for anc in ancestors(path) {
                if !ops.reg_key_exists(&anc)? {
                    created_from = Some(anc);
                    break;
                }
            }
            Prev::Reg {
                value,
                created_from,
            }
        }
        Action::Service { name, .. } => Prev::Service {
            start: ops.service_start(name)?,
        },
        Action::Task { path, .. } => Prev::Task {
            enabled: ops.task_enabled(path)?,
        },
        Action::Appx { package } => Prev::Appx {
            installed: ops.appx_installed(package)?,
        },
        Action::Driver {
            vendor, setting, ..
        } => {
            let s = ops.driver_get(*vendor, setting)?;
            Prev::Driver {
                present: s.is_some(),
                value: s.filter(|s| s.custom).and_then(|s| s.value),
            }
        }
        Action::Cmd { capture, .. } => Prev::Cmd {
            captured: match capture {
                Some(script) => Some(ops.run(script)?).filter(|v| safe_token(v)),
                None => None,
            },
        },
    })
}

fn execute(ops: &dyn SystemOps, a: &Action, prev: &Prev) -> Result<()> {
    match a {
        Action::Reg {
            path,
            name,
            set: Some(v),
            ..
        } => ops.reg_set(path, name, v),
        Action::Reg {
            path,
            name,
            set: None,
            ..
        } => ops.reg_delete(path, name),
        // A service or task that does not exist on this build is skipped.
        Action::Service { name, start, .. } => match prev {
            Prev::Service { start: None } => Ok(()),
            _ => ops.service_set_start(name, *start),
        },
        Action::Task { path, enabled } => match prev {
            Prev::Task { enabled: None } => Ok(()),
            _ => ops.task_set_enabled(path, *enabled),
        },
        Action::Appx { package } => match prev {
            Prev::Appx { installed: true } => ops.appx_remove(package),
            _ => Ok(()),
        },
        Action::Driver {
            vendor,
            setting,
            value,
            ..
        } => match prev {
            Prev::Driver { present: false, .. } => Ok(()),
            _ => ops.driver_set(*vendor, setting, Some(*value)),
        },
        Action::Cmd { apply, .. } => ops.run(apply).map(|_| ()),
    }
}

/// False when the catalog changed since the record was made, so the recorded
/// state belongs to a different kind of action.
fn same_kind(a: &Action, prev: &Prev) -> bool {
    matches!(
        (a, prev),
        (Action::Reg { .. }, Prev::Reg { .. })
            | (Action::Service { .. }, Prev::Service { .. })
            | (Action::Task { .. }, Prev::Task { .. })
            | (Action::Appx { .. }, Prev::Appx { .. })
            | (Action::Driver { .. }, Prev::Driver { .. })
            | (Action::Cmd { .. }, Prev::Cmd { .. })
    )
}

fn undo(ops: &dyn SystemOps, a: &Action, prev: &Prev) -> Result<()> {
    match (a, prev) {
        (
            Action::Reg { path, name, .. },
            Prev::Reg {
                value,
                created_from,
            },
        ) => {
            match value {
                Some(v) => ops.reg_set(path, name, v)?,
                None => ops.reg_delete(path, name)?,
            }
            if let Some(top) = created_from {
                for anc in ancestors(path).iter().rev() {
                    if !ops.reg_delete_key_if_empty(anc)? || anc == top {
                        break;
                    }
                }
            }
            Ok(())
        }
        (Action::Service { name, .. }, Prev::Service { start: Some(s) }) => {
            ops.service_set_start(name, *s)
        }
        (Action::Task { path, .. }, Prev::Task { enabled: Some(e) }) => {
            ops.task_set_enabled(path, *e)
        }
        (Action::Appx { package }, Prev::Appx { installed: true }) => ops.appx_restore(package),
        (
            Action::Driver {
                vendor, setting, ..
            },
            Prev::Driver {
                present: true,
                value,
            },
        ) => ops.driver_set(*vendor, setting, *value),
        (
            Action::Cmd {
                revert, default, ..
            },
            Prev::Cmd { captured },
        ) => ops
            // The record is a file any program can edit, and this runs elevated.
            .run(&fill(
                revert,
                captured
                    .as_deref()
                    .filter(|v| safe_token(v))
                    .or(default.as_deref()),
            ))
            .map(|_| ()),
        _ => Ok(()),
    }
}

/// Revert to Windows defaults when no recorded state exists.
fn undo_default(ops: &dyn SystemOps, a: &Action) -> Result<()> {
    match a {
        Action::Reg {
            path,
            name,
            default,
            ..
        } => match default {
            Some(v) => ops.reg_set(path, name, v),
            None => ops.reg_delete(path, name),
        },
        Action::Service {
            name,
            default: Some(s),
            ..
        } => match ops.service_start(name)? {
            Some(_) => ops.service_set_start(name, *s),
            None => Ok(()),
        },
        Action::Service { .. } => Ok(()),
        Action::Task { path, enabled } => match ops.task_enabled(path)? {
            Some(_) => ops.task_set_enabled(path, !enabled),
            None => Ok(()),
        },
        Action::Appx { package } => match ops.appx_installed(package)? {
            true => Ok(()),
            false => ops.appx_restore(package),
        },
        Action::Driver {
            vendor,
            setting,
            default,
            ..
        } => match ops.driver_get(*vendor, setting)? {
            Some(_) => ops.driver_set(*vendor, setting, *default),
            None => Ok(()),
        },
        Action::Cmd {
            revert, default, ..
        } => ops.run(&fill(revert, default.as_deref())).map(|_| ()),
    }
}

/// Captured values are substituted into scripts, so only plain tokens are kept.
fn safe_token(v: &str) -> bool {
    !v.is_empty()
        && v.len() <= 64
        && v.chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_.{}".contains(c))
}

fn fill(script: &str, prev: Option<&str>) -> String {
    script.replace("{prev}", prev.unwrap_or(""))
}

/// Apply all actions. On failure, everything already done is rolled back.
pub fn apply(ops: &dyn SystemOps, t: &Tweak) -> Result<Vec<Prev>> {
    ops.refresh();
    let mut done: Vec<Prev> = Vec::with_capacity(t.actions.len());
    for a in &t.actions {
        let step = capture(ops, a).and_then(|p| execute(ops, a, &p).map(|_| p));
        match step {
            Ok(p) => done.push(p),
            Err(e) => {
                for (a, p) in t.actions.iter().zip(done.iter()).rev() {
                    let _ = undo(ops, a, p);
                }
                return Err(e);
            }
        }
    }
    Ok(done)
}

/// Revert using recorded state when available, else Windows defaults.
pub fn revert(ops: &dyn SystemOps, t: &Tweak, prev: Option<&[Prev]>) -> Result<()> {
    ops.refresh();
    let mut first_err = None;
    for (i, a) in t.actions.iter().enumerate().rev() {
        let r = match prev.and_then(|p| p.get(i)).filter(|p| same_kind(a, p)) {
            Some(p) => undo(ops, a, p),
            None => undo_default(ops, a),
        };
        if let Err(e) = r {
            first_err.get_or_insert(e);
        }
    }
    first_err.map_or(Ok(()), Err)
}

/// Describe what applying would change, without changing anything.
pub fn plan(ops: &dyn SystemOps, t: &Tweak) -> Vec<Change> {
    t.actions
        .iter()
        .map(|a| match a {
            Action::Reg {
                path, name, set, ..
            } => Change {
                target: format!(
                    "{path}\\{}",
                    if name.is_empty() { "(Default)" } else { name }
                ),
                from: show(&ops.reg_get(path, name).ok().flatten()),
                to: show(set),
            },
            Action::Service { name, start, .. } => Change {
                target: format!("Service {name}"),
                from: ops
                    .service_start(name)
                    .ok()
                    .flatten()
                    .map_or("(not installed)".into(), |s| format!("{s:?}")),
                to: format!("{start:?}"),
            },
            Action::Task { path, enabled } => Change {
                target: format!("Task {path}"),
                from: match ops.task_enabled(path).ok().flatten() {
                    Some(true) => "Enabled".into(),
                    Some(false) => "Disabled".into(),
                    None => "(not present)".into(),
                },
                to: if *enabled {
                    "Enabled".into()
                } else {
                    "Disabled".into()
                },
            },
            Action::Appx { package } => Change {
                target: format!("App package {package}"),
                from: if ops.appx_installed(package).unwrap_or(false) {
                    "Installed"
                } else {
                    "Not installed"
                }
                .into(),
                to: "Removed for current user".into(),
            },
            Action::Driver {
                vendor,
                setting,
                value,
                ..
            } => Change {
                target: format!("{vendor:?} driver: {setting}"),
                from: match ops.driver_get(*vendor, setting).ok().flatten() {
                    Some(Setting { value: Some(v), .. }) => v.to_string(),
                    Some(_) => "(driver default)".into(),
                    None => "(not available)".into(),
                },
                to: value.to_string(),
            },
            Action::Cmd { apply, .. } => Change {
                target: "PowerShell".into(),
                from: String::new(),
                to: apply.clone(),
            },
        })
        .collect()
}

/// Built-in catalog, generated by `npm run catalog`.
pub fn load_catalog() -> Vec<Tweak> {
    serde_json::from_str(include_str!("../../catalog/catalog.json"))
        .expect("catalog.json is invalid")
}
