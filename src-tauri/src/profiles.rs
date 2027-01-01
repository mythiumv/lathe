//! Profiles for the tray, the command line and game sessions. The Settings page
//! switches with `switchPlan` in src/lib/profiles.ts; keep the rules the same.

use crate::commands::batch_id;
use crate::engine::{self, Platform, Risk, Tweak, TweakState};
use crate::store::Store;
use crate::sys::SystemOps;
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub ids: Vec<String>,
    /// File names of the games that turn this profile on, such as `game.exe`.
    #[serde(default)]
    pub games: Vec<String>,
}

/// The saved profiles. Entries that cannot be read are left out.
pub fn list(settings: &Value) -> Vec<Profile> {
    settings
        .get("profiles")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|p| serde_json::from_value(p.clone()).ok())
        .collect()
}

/// A profile by ID, or by name in any case.
pub fn find(settings: &Value, name: &str) -> Option<Profile> {
    let all = list(settings);
    all.iter()
        .find(|p| p.id == name)
        .or_else(|| {
            all.iter()
                .find(|p| p.name.to_lowercase() == name.trim().to_lowercase())
        })
        .cloned()
}

pub fn active(settings: &Value) -> Option<&str> {
    settings.get("activeProfile").and_then(Value::as_str)
}

#[derive(Debug, Default)]
pub struct Switched {
    pub applied: Vec<String>,
    pub reverted: Vec<String>,
    pub failed: Vec<(String, String)>,
}

/// Apply the profile's tweaks that are not on, and revert the previous profile's
/// that the new one does not have. Danger Zone tweaks and apps are left alone.
/// `before` runs once, and only when there is something to apply.
pub fn switch(
    ops: &dyn SystemOps,
    cat: &[Tweak],
    store: &Store,
    p: &Platform,
    target: &Profile,
    before: impl FnOnce(),
) -> Switched {
    let settings = store.settings();
    let previous = active(&settings)
        .filter(|id| *id != target.id)
        .and_then(|id| list(&settings).into_iter().find(|x| x.id == id))
        .map(|x| x.ids)
        .unwrap_or_default();
    let (apply, revert): (Vec<&Tweak>, Vec<&Tweak>) = {
        let usable = |id: &String| {
            cat.iter()
                .find(|t| &t.id == id && t.risk != Risk::Dangerous && t.os_ok(p))
        };
        let extra = previous.iter().filter(|id| !target.ids.contains(id));
        let (a, r): (Vec<_>, Vec<_>) = (
            target.ids.iter().filter_map(usable).collect(),
            extra.filter_map(usable).collect(),
        );
        ops.refresh();
        ops.prefetch(&engine::detect_scripts(a.iter().chain(&r).copied()));
        let state = |t: &Tweak| engine::detect(ops, t, store.record(&t.id).is_some());
        let on = |s: TweakState| matches!(s, TweakState::Applied | TweakState::Partial);
        (
            a.into_iter()
                .filter(|t| !on(state(t)) && state(t) != TweakState::Unavailable)
                .collect(),
            r.into_iter().filter(|t| on(state(t))).collect(),
        )
    };
    if !apply.is_empty() {
        before();
    }
    let batch = batch_id();
    let mut res = Switched::default();
    for t in apply {
        match store.apply_in_group(ops, cat, t) {
            Ok(()) => {
                let note = format!("applied from profile {}", target.name);
                store.log_batch(&batch, "apply", &t.id, &note);
                res.applied.push(t.id.clone());
            }
            Err(e) => {
                store.log_batch(&batch, "error", &t.id, &format!("apply failed: {e}"));
                res.failed.push((t.id.clone(), e));
            }
        }
    }
    for t in revert {
        match store.revert_tweak(ops, cat, t) {
            Ok(how) => {
                store.log_batch(&batch, "revert", &t.id, how);
                res.reverted.push(t.id.clone());
            }
            Err(e) => {
                store.log_batch(&batch, "error", &t.id, &format!("revert failed: {e}"));
                res.failed.push((t.id.clone(), e));
            }
        }
    }
    store.patch_settings(json!({ "activeProfile": target.id }));
    res
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::sys::{mock::MockOps, RegValue};

    pub const P: &str = "HKLM\\SOFTWARE\\LatheProfiles";

    /// A tweak that sets the registry value named like its ID to 1.
    pub fn tweak(id: &str, more: Value) -> Tweak {
        let mut v = json!({
            "id": id, "category": "gaming", "risk": "safe", "verified": "",
            "os": { "win10": true, "win11": true },
            "actions": [{ "type": "reg", "path": P, "name": id, "set": { "kind": "dword", "value": 1 } }]
        });
        for (k, x) in more.as_object().unwrap() {
            v[k] = x.clone();
        }
        serde_json::from_value(v).unwrap()
    }

    pub fn store(settings: Value) -> Store {
        static N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let n = N.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("lathe-profiles-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let s = Store::open(dir, false);
        s.patch_settings(settings);
        s
    }

    pub fn is_on(ops: &MockOps, id: &str) -> bool {
        ops.reg_get(P, id).unwrap() == Some(RegValue::Dword(1))
    }

    #[test]
    fn switching_reverts_only_the_previous_profiles_extras() {
        let cat = ["a", "b", "c", "mine"].map(|id| tweak(id, json!({})));
        let ops = MockOps::new();
        let s = store(json!({
            "activeProfile": "1",
            "profiles": [{ "id": "1", "name": "Work", "ids": ["a", "b"] }, { "id": "2", "name": "Gaming", "ids": ["b", "c", "gone"] }]
        }));
        for t in [&cat[0], &cat[1], &cat[3]] {
            s.apply_tweak(&ops, t).unwrap();
        }
        let target = find(&s.settings(), " gaming").unwrap();
        let r = switch(&ops, &cat, &s, &Platform::default(), &target, || ());
        assert_eq!(
            (r.applied, r.reverted),
            (vec!["c".to_string()], vec!["a".to_string()])
        );
        assert!(!is_on(&ops, "a") && is_on(&ops, "b") && is_on(&ops, "mine"));
        assert_eq!(active(&s.settings()), Some("2"));
    }

    #[test]
    fn switching_never_applies_danger_zone_tweaks() {
        let cat = [tweak("d", json!({ "risk": "dangerous" }))];
        let (ops, s) = (MockOps::new(), store(json!({})));
        let p = Profile {
            ids: vec!["d".into()],
            ..Default::default()
        };
        assert!(
            switch(&ops, &cat, &s, &Platform::default(), &p, || panic!())
                .applied
                .is_empty()
        );
        assert!(!is_on(&ops, "d"));
    }
}
