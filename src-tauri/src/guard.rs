//! Lathe Guard: finds tweaks that Windows reset and optionally re-applies them.

use crate::commands::batch_id;
use crate::engine::{self, Platform, Risk, Tweak, TweakState};
use crate::hardware::build_number;
use crate::store::Store;
use crate::sys::SystemOps;
use serde::Serialize;
use serde_json::json;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GuardReport {
    pub reset: Vec<String>,
    pub reapplied: Vec<String>,
    pub failed: Vec<(String, String)>,
    pub skipped_danger: Vec<String>,
    pub os_changed: bool,
}

/// Tweaks Lathe recorded that now detect as not applied (the Home health rule).
/// Tweaks the OS no longer supports are ignored.
pub fn find_reset(ops: &dyn SystemOps, cat: &[Tweak], store: &Store, p: &Platform) -> Vec<String> {
    let applied = store.applied_ids();
    let mine: Vec<&Tweak> = cat
        .iter()
        .filter(|t| t.os_ok(p) && applied.contains(&t.id))
        .collect();
    if mine.is_empty() {
        return vec![];
    }
    // Guard runs for days, so never answer from the last check's caches.
    ops.refresh();
    ops.prefetch(&engine::detect_scripts(mine.iter().copied()));
    let states: Vec<(&Tweak, TweakState)> = mine
        .into_iter()
        .map(|t| (t, engine::detect(ops, t, true)))
        .collect();
    // Records from before groups existed: the other power plan was not reset,
    // it was replaced.
    let replaced = |t: &Tweak| {
        t.group.is_some()
            && states
                .iter()
                .any(|(o, s)| o.group == t.group && *s == TweakState::Applied)
    };
    states
        .iter()
        .filter(|(t, s)| *s == TweakState::NotApplied && !replaced(t))
        .map(|(t, _)| t.id.clone())
        .collect()
}

pub fn check(
    ops: &dyn SystemOps,
    cat: &[Tweak],
    store: &Store,
    p: &Platform,
    auto: bool,
) -> GuardReport {
    let mut r = GuardReport {
        reset: find_reset(ops, cat, store, p),
        ..Default::default()
    };
    let batch = batch_id();
    for id in &r.reset {
        let Some(t) = cat.iter().find(|t| &t.id == id) else {
            continue;
        };
        if t.risk == Risk::Dangerous {
            r.skipped_danger.push(id.clone());
        } else if auto {
            match store.apply_in_group(ops, cat, t) {
                Ok(()) => {
                    store.log_batch(&batch, "apply", id, "reapplied by Guard");
                    r.reapplied.push(id.clone());
                }
                Err(e) => {
                    store.log_batch(&batch, "error", id, &format!("Guard re-apply failed: {e}"));
                    r.failed.push((id.clone(), e));
                }
            }
        }
    }
    // UBR is not in Platform, so read it the way hardware detection does.
    let now = format!("{}.{}", p.build, build_number(ops).1);
    let last = store.setting_str("guardLastBuild");
    r.os_changed = last.is_some_and(|l| l != now);
    store.patch_settings(json!({ "guardLastBuild": now }));
    r
}

/// (title, body) of the toast for a check that found something.
fn notify_text(r: &GuardReport, auto: bool) -> Option<(String, String)> {
    if r.reset.is_empty() {
        return None;
    }
    let left = if auto {
        r.failed.len() + r.skipped_danger.len()
    } else {
        r.reset.len()
    };
    let (title, body) = if auto && !r.reapplied.is_empty() {
        let t = format!("Lathe Guard re-applied {} changes", r.reapplied.len());
        let b = if left > 0 {
            format!("Something undid {left} more of your changes. Open Lathe to apply them again.")
        } else {
            "You can undo this in Activity > History.".to_string()
        };
        (t, b)
    } else {
        let b = format!("Something undid {left} of your changes. Open Lathe to apply them again.");
        ("Lathe Guard".to_string(), b)
    };
    let prefix = if r.os_changed {
        "After a Windows update: "
    } else {
        ""
    };
    Some((title, format!("{prefix}{body}")))
}

/// Windows toast for a check that found something, or for any check when the
/// user is waiting for the `answer`.
pub fn notify(ops: &dyn SystemOps, r: &GuardReport, auto: bool, answer: bool) {
    let all_well = || {
        (
            "Lathe Guard".to_string(),
            "All of your changes are still in place.".to_string(),
        )
    };
    if let Some((title, body)) = notify_text(r, auto).or_else(|| answer.then(all_well)) {
        crate::cli::toast(ops, &title, &body);
    }
}

/// False when the last check already reported exactly these leftovers, so the
/// same reset is not announced every 6 hours. Remembers them for the next call.
pub fn is_news(store: &Store, r: &GuardReport) -> bool {
    let left: Vec<&String> = r
        .reset
        .iter()
        .filter(|id| !r.reapplied.contains(id))
        .collect();
    let now = json!(left);
    if store.settings().get("guardNotified") == Some(&now) {
        return !r.reapplied.is_empty();
    }
    store.patch_settings(json!({ "guardNotified": now }));
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::{Action, OsReq, Reboot};
    use crate::sys::{mock::MockOps, RegValue};

    #[test]
    fn notify_text_choice() {
        let danger = GuardReport {
            reset: vec!["g".into()],
            skipped_danger: vec!["g".into()],
            ..Default::default()
        };
        let (_, body) = notify_text(&danger, true).unwrap();
        assert!(body.starts_with("Something undid 1 of your changes"));
        let done = GuardReport {
            reset: vec!["a".into(), "b".into()],
            reapplied: vec!["a".into(), "b".into()],
            ..Default::default()
        };
        assert!(notify_text(&done, true).unwrap().0.contains("re-applied 2"));
        assert!(notify_text(&GuardReport::default(), true).is_none());
        let os = GuardReport {
            os_changed: true,
            ..danger
        };
        assert!(notify_text(&os, false)
            .unwrap()
            .1
            .starts_with("After a Windows update: "));
    }

    const P: &str = "HKLM\\SOFTWARE\\Policies\\GuardTest";

    fn tweak(risk: Risk, max_build: Option<u32>) -> Tweak {
        Tweak {
            id: "g".into(),
            category: "privacy".into(),
            risk,
            os: OsReq {
                win10: true,
                win11: true,
                min_build: None,
                max_build,
            },
            hw: None,
            reboot: Reboot::None,
            tags: vec![],
            goals: vec![],
            verified: String::new(),
            recommended: true,
            vendor_tool: None,
            group: None,
            actions: vec![Action::Reg {
                path: P.into(),
                name: "V".into(),
                set: Some(RegValue::Dword(0)),
                default: None,
            }],
        }
    }

    fn plat() -> Platform {
        Platform {
            build: 22631,
            ..Default::default()
        }
    }

    fn store() -> Store {
        static N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let n = N.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("lathe-guard-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        Store::open(dir, false)
    }

    /// Tweak applied through Lathe, then Windows sets the value back.
    fn reset_setup(t: &Tweak) -> (MockOps, Store) {
        let ops = MockOps::new();
        let s = store();
        s.apply_tweak(&ops, t).unwrap();
        ops.reg_set(P, "V", &RegValue::Dword(1)).unwrap();
        (ops, s)
    }

    fn value(ops: &MockOps) -> Option<RegValue> {
        ops.reg_get(P, "V").unwrap()
    }

    #[test]
    fn guard_finds_reset_tweak() {
        let t = tweak(Risk::Safe, None);
        let (ops, s) = reset_setup(&t);
        assert_eq!(find_reset(&ops, &[t], &s, &plat()), vec!["g"]);
    }

    #[test]
    fn guard_reports_the_same_reset_once() {
        let t = tweak(Risk::Safe, None);
        let (ops, s) = reset_setup(&t);
        let cat = [t];
        assert!(is_news(&s, &check(&ops, &cat, &s, &plat(), false)));
        assert!(!is_news(&s, &check(&ops, &cat, &s, &plat(), false)));
        // Fixed, then reset again: worth a new notification.
        assert!(is_news(&s, &check(&ops, &cat, &s, &plat(), true)));
        ops.reg_set(P, "V", &RegValue::Dword(1)).unwrap();
        assert!(is_news(&s, &check(&ops, &cat, &s, &plat(), false)));
    }

    #[test]
    fn guard_ignores_a_replaced_power_plan() {
        let mut a = tweak(Risk::Safe, None);
        a.group = Some("plan".into());
        let mut b = a.clone();
        b.id = "b".into();
        if let Action::Reg { set, .. } = &mut b.actions[0] {
            *set = Some(RegValue::Dword(5));
        }
        let (ops, s) = (MockOps::new(), store());
        // Two records, as older versions left them.
        s.apply_tweak(&ops, &a).unwrap();
        s.apply_tweak(&ops, &b).unwrap();
        assert!(find_reset(&ops, &[a, b], &s, &plat()).is_empty());
    }

    #[test]
    fn guard_ignores_unrecorded() {
        let t = tweak(Risk::Safe, None);
        let ops = MockOps::new();
        assert!(find_reset(&ops, &[t], &store(), &plat()).is_empty());
    }

    #[test]
    fn guard_reapplies_in_auto_mode() {
        let t = tweak(Risk::Safe, None);
        let (ops, s) = reset_setup(&t);
        let r = check(&ops, std::slice::from_ref(&t), &s, &plat(), true);
        assert_eq!(r.reapplied, vec!["g"]);
        assert_eq!(engine::detect(&ops, &t, true), TweakState::Applied);
        assert!(s.activity(10).iter().any(|e| e.get("batch").is_some()
            && e["message"] == "reapplied by Guard"
            && e["target"] == "g"));
    }

    #[test]
    fn guard_ask_mode_changes_nothing() {
        let t = tweak(Risk::Safe, None);
        let (ops, s) = reset_setup(&t);
        let r = check(&ops, &[t], &s, &plat(), false);
        assert_eq!(r.reset, vec!["g"]);
        assert!(r.reapplied.is_empty());
        assert_eq!(value(&ops), Some(RegValue::Dword(1)));
    }

    #[test]
    fn guard_never_reapplies_dangerous() {
        let t = tweak(Risk::Dangerous, None);
        let (ops, s) = reset_setup(&t);
        for auto in [true, false] {
            let r = check(&ops, std::slice::from_ref(&t), &s, &plat(), auto);
            assert_eq!(r.skipped_danger, vec!["g"]);
            assert!(r.reapplied.is_empty());
            assert_eq!(value(&ops), Some(RegValue::Dword(1)));
        }
    }

    #[test]
    fn guard_skips_os_incompatible() {
        let t = tweak(Risk::Safe, Some(19045));
        let (ops, s) = reset_setup(&t);
        assert!(check(&ops, &[t], &s, &plat(), true).reset.is_empty());
    }
}
