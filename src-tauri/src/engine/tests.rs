use super::*;
use crate::sys::mock::MockOps;

fn tweak(actions: Vec<Action>) -> Tweak {
    Tweak {
        id: "test".into(),
        category: "privacy".into(),
        risk: Risk::Safe,
        os: OsReq {
            win10: true,
            win11: true,
            min_build: None,
            max_build: None,
        },
        hw: None,
        reboot: Reboot::None,
        tags: vec![],
        goals: vec![],
        verified: String::new(),
        recommended: true,
        vendor_tool: None,
        group: None,
        actions,
    }
}

const P: &str = "HKLM\\SOFTWARE\\Policies\\Test\\Sub";

fn reg(set: Option<RegValue>) -> Action {
    Action::Reg {
        path: P.into(),
        name: "V".into(),
        set,
        default: None,
    }
}

#[test]
fn reg_apply_and_revert_restores_absent_value_and_keys() {
    let ops = MockOps::new().with_value("HKLM\\SOFTWARE\\Keep", "x", RegValue::Dword(1));
    ops.keys.lock().unwrap().insert("hklm\\software".into());
    let t = tweak(vec![reg(Some(RegValue::Dword(0)))]);
    assert_eq!(detect(&ops, &t, false), TweakState::NotApplied);
    let prev = apply(&ops, &t).unwrap();
    assert_eq!(detect(&ops, &t, true), TweakState::Applied);
    assert_eq!(
        prev,
        vec![Prev::Reg {
            value: None,
            created_from: Some("HKLM\\SOFTWARE\\Policies".into())
        }]
    );
    revert(&ops, &t, Some(&prev)).unwrap();
    assert_eq!(ops.reg_get(P, "V").unwrap(), None);
    assert!(!ops.reg_key_exists("HKLM\\SOFTWARE\\Policies").unwrap());
    assert!(ops.reg_key_exists("HKLM\\SOFTWARE").unwrap());
}

#[test]
fn reg_revert_restores_previous_value() {
    let ops = MockOps::new().with_value(P, "V", RegValue::Dword(7));
    let t = tweak(vec![reg(Some(RegValue::Dword(0)))]);
    let prev = apply(&ops, &t).unwrap();
    assert_eq!(ops.reg_get(P, "V").unwrap(), Some(RegValue::Dword(0)));
    revert(&ops, &t, Some(&prev)).unwrap();
    assert_eq!(ops.reg_get(P, "V").unwrap(), Some(RegValue::Dword(7)));
}

#[test]
fn reg_revert_keeps_keys_shared_with_other_values() {
    let ops = MockOps::new();
    let t = tweak(vec![reg(Some(RegValue::Dword(1)))]);
    let prev = apply(&ops, &t).unwrap();
    ops.reg_set(P, "Other", &RegValue::Dword(1)).unwrap();
    revert(&ops, &t, Some(&prev)).unwrap();
    assert!(ops.reg_key_exists(P).unwrap());
    assert_eq!(ops.reg_get(P, "Other").unwrap(), Some(RegValue::Dword(1)));
}

#[test]
fn reg_delete_action() {
    let ops = MockOps::new().with_value(P, "V", RegValue::Sz("a".into()));
    let t = tweak(vec![reg(None)]);
    let prev = apply(&ops, &t).unwrap();
    assert_eq!(detect(&ops, &t, true), TweakState::Applied);
    revert(&ops, &t, Some(&prev)).unwrap();
    assert_eq!(ops.reg_get(P, "V").unwrap(), Some(RegValue::Sz("a".into())));
}

#[test]
fn service_round_trip_and_missing_service_is_skipped() {
    let ops = MockOps::new().with_service("DiagTrack", StartType::Auto);
    let t = tweak(vec![
        Action::Service {
            name: "DiagTrack".into(),
            start: StartType::Disabled,
            default: None,
        },
        Action::Service {
            name: "Missing".into(),
            start: StartType::Disabled,
            default: None,
        },
    ]);
    let prev = apply(&ops, &t).unwrap();
    assert_eq!(
        ops.service_start("DiagTrack").unwrap(),
        Some(StartType::Disabled)
    );
    assert_eq!(detect(&ops, &t, true), TweakState::Applied);
    revert(&ops, &t, Some(&prev)).unwrap();
    assert_eq!(
        ops.service_start("DiagTrack").unwrap(),
        Some(StartType::Auto)
    );
}

#[test]
fn task_and_partial_state() {
    let ops = MockOps::new().with_task("\\A", true).with_task("\\B", true);
    let t = tweak(vec![
        Action::Task {
            path: "\\A".into(),
            enabled: false,
        },
        Action::Task {
            path: "\\B".into(),
            enabled: false,
        },
    ]);
    ops.task_set_enabled("\\A", false).unwrap();
    assert_eq!(detect(&ops, &t, false), TweakState::Partial);
    let prev = apply(&ops, &t).unwrap();
    revert(&ops, &t, Some(&prev)).unwrap();
    // A was already disabled before apply, so it stays disabled.
    assert_eq!(ops.task_enabled("\\A").unwrap(), Some(false));
    assert_eq!(ops.task_enabled("\\B").unwrap(), Some(true));
}

#[test]
fn appx_remove_and_restore() {
    let ops = MockOps::new().with_appx("Microsoft.BingNews");
    let t = tweak(vec![Action::Appx {
        package: "Microsoft.BingNews".into(),
    }]);
    assert_eq!(detect(&ops, &t, false), TweakState::NotApplied);
    let prev = apply(&ops, &t).unwrap();
    assert_eq!(detect(&ops, &t, true), TweakState::Applied);
    revert(&ops, &t, Some(&prev)).unwrap();
    assert!(ops.appx_installed("Microsoft.BingNews").unwrap());
    let missing = tweak(vec![Action::Appx {
        package: "Nope".into(),
    }]);
    assert_eq!(detect(&ops, &missing, false), TweakState::Unavailable);
}

#[test]
fn failed_apply_rolls_back() {
    let ops = MockOps::new().with_value(P, "V", RegValue::Dword(5));
    let t = tweak(vec![
        reg(Some(RegValue::Dword(0))),
        Action::Reg {
            path: "BAD\\x".into(),
            name: "y".into(),
            set: Some(RegValue::Dword(1)),
            default: None,
        },
    ]);
    assert!(apply(&ops, &t).is_err());
    assert_eq!(ops.reg_get(P, "V").unwrap(), Some(RegValue::Dword(5)));
}

#[test]
fn cmd_detect_apply_revert() {
    let ops = MockOps::new();
    ops.scripts
        .lock()
        .unwrap()
        .insert("detect".into(), "True".into());
    let t = tweak(vec![Action::Cmd {
        apply: "on".into(),
        revert: "off".into(),
        detect: Some("detect".into()),
        capture: None,
        default: None,
    }]);
    assert_eq!(detect(&ops, &t, false), TweakState::Applied);
    let prev = apply(&ops, &t).unwrap();
    revert(&ops, &t, Some(&prev)).unwrap();
    assert_eq!(*ops.ran.lock().unwrap(), vec!["detect", "on", "off"]);
}

#[test]
fn cmd_capture_is_substituted_and_sanitized() {
    let ops = MockOps::new();
    ops.scripts
        .lock()
        .unwrap()
        .insert("cap".into(), "381b4222-f694".into());
    let t = tweak(vec![Action::Cmd {
        apply: "on".into(),
        revert: "set {prev}".into(),
        detect: None,
        capture: Some("cap".into()),
        default: Some("dflt".into()),
    }]);
    let prev = apply(&ops, &t).unwrap();
    revert(&ops, &t, Some(&prev)).unwrap();
    assert_eq!(ops.ran.lock().unwrap().last().unwrap(), "set 381b4222-f694");
    ops.scripts
        .lock()
        .unwrap()
        .insert("cap".into(), "x; rm -rf".into());
    let prev = apply(&ops, &t).unwrap();
    revert(&ops, &t, Some(&prev)).unwrap();
    assert_eq!(ops.ran.lock().unwrap().last().unwrap(), "set dflt");
}

#[test]
fn revert_without_record_uses_defaults() {
    let ops = MockOps::new().with_value(P, "V", RegValue::Dword(0));
    let t = tweak(vec![Action::Reg {
        path: P.into(),
        name: "V".into(),
        set: Some(RegValue::Dword(0)),
        default: Some(RegValue::Dword(1)),
    }]);
    revert(&ops, &t, None).unwrap();
    assert_eq!(ops.reg_get(P, "V").unwrap(), Some(RegValue::Dword(1)));
}

#[test]
fn gating() {
    let mut t = tweak(vec![]);
    t.os = OsReq {
        win10: false,
        win11: true,
        min_build: Some(22621),
        max_build: None,
    };
    t.hw = Some(HwReq {
        cpu: Some("intel".into()),
        gpu: None,
        chassis: Some("laptop".into()),
    });
    let mut p = Platform {
        build: 22631,
        cpu_vendor: "Intel".into(),
        gpu_vendors: vec![],
        laptop: true,
    };
    assert!(t.os_ok(&p) && t.hw_ok(&p));
    p.build = 19045;
    assert!(!t.os_ok(&p));
    p.laptop = false;
    assert!(!t.hw_ok(&p));
}

#[test]
fn plan_is_side_effect_free() {
    let ops = MockOps::new();
    let t = tweak(vec![reg(Some(RegValue::Dword(1)))]);
    let changes = plan(&ops, &t);
    assert_eq!(changes[0].from, "(not set)");
    assert_eq!(ops.reg_get(P, "V").unwrap(), None);
}

#[test]
fn catalog_is_valid() {
    let cat = load_catalog();
    let mut ids = std::collections::HashSet::new();
    for t in &cat {
        assert!(ids.insert(t.id.clone()), "duplicate id {}", t.id);
        assert!(!t.actions.is_empty(), "{} has no actions", t.id);
        assert!(!t.verified.is_empty(), "{} has no verification note", t.id);
        assert!(
            !(t.recommended && t.risk != Risk::Safe),
            "{} recommended but not safe",
            t.id
        );
        for a in &t.actions {
            if let Action::Reg { path, .. } = a {
                crate::sys::split_hive(path).unwrap();
            }
        }
    }
    assert!(cat.len() >= 200, "catalog has only {} tweaks", cat.len());
}

/// Read-only check of the catalog against the live system: lists services and
/// tasks that do not exist here and detect scripts that fail.
/// Run with `cargo test audit_live -- --ignored --nocapture`.
#[cfg(windows)]
#[test]
#[ignore]
fn audit_live() {
    let ops = crate::sys::win::WinOps::new();
    let build = crate::hardware::build_number(&ops).0;
    println!("build {build}");
    for t in load_catalog() {
        for a in &t.actions {
            let missing = match a {
                Action::Service { name, .. } => ops
                    .service_start(name)
                    .unwrap()
                    .is_none()
                    .then(|| format!("service {name}")),
                Action::Task { path, .. } => ops
                    .task_enabled(path)
                    .unwrap()
                    .is_none()
                    .then(|| format!("task {path}")),
                Action::Cmd {
                    detect: Some(d), ..
                } => ops.run(d).err().map(|e| format!("detect error: {e}")),
                _ => None,
            };
            if let Some(m) = missing {
                println!("{:<45} {m}", t.id);
            }
        }
        println!("{:<45} {:?}", t.id, detect(&ops, &t, false));
    }
}

mod store_records {
    use super::*;
    use crate::store::Store;

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("lathe-test-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn value_tweak() -> Tweak {
        tweak(vec![reg(Some(RegValue::Dword(1)))])
    }

    #[test]
    fn reapplying_keeps_the_original_snapshot() {
        let dir = temp_dir("reapply");
        let store = Store::open(dir.clone(), false);
        let ops = MockOps::new().with_value(P, "V", RegValue::Dword(7));
        let t = value_tweak();
        store.apply_tweak(&ops, &t).unwrap();
        store.apply_tweak(&ops, &t).unwrap(); // the CLI used to overwrite the record here
        revert(
            &ops,
            &t,
            store.record("test").as_ref().map(|r| r.prev.as_slice()),
        )
        .unwrap();
        assert_eq!(ops.reg_get(P, "V").unwrap(), Some(RegValue::Dword(7)));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_failed_save_undoes_the_change() {
        let dir = temp_dir("savefail");
        let store = Store::open(dir.clone(), false);
        // A directory where state.json should be makes every save fail.
        std::fs::create_dir_all(dir.join("state.json")).unwrap();
        let ops = MockOps::new().with_value(P, "V", RegValue::Dword(7));
        let err = store.apply_tweak(&ops, &value_tweak()).unwrap_err();
        assert!(err.contains("undone"), "{err}");
        assert_eq!(ops.reg_get(P, "V").unwrap(), Some(RegValue::Dword(7)));
        assert!(store.record("test").is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn an_unreadable_state_file_is_kept_not_overwritten() {
        let dir = temp_dir("corrupt");
        std::fs::write(dir.join("state.json"), "{ not json").unwrap();
        let store = Store::open(dir.clone(), false);
        let ops = MockOps::new();
        store.apply_tweak(&ops, &value_tweak()).unwrap();
        let kept: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|n| n.starts_with("state.unreadable-"))
            .collect();
        assert_eq!(kept.len(), 1);
        assert_eq!(
            std::fs::read_to_string(dir.join(&kept[0])).unwrap(),
            "{ not json"
        );
        let _ = std::fs::remove_dir_all(dir);
    }
}

fn plan_action() -> Action {
    Action::Cmd {
        apply: "set new".into(),
        revert: "set {prev}".into(),
        detect: None,
        capture: None,
        default: Some("fallback".into()),
    }
}

#[test]
fn edited_record_cannot_inject_commands() {
    let ops = MockOps::new();
    let t = tweak(vec![plan_action()]);
    let prev = [Prev::Cmd {
        captured: Some("x; evil".into()),
    }];
    revert(&ops, &t, Some(&prev)).unwrap();
    assert_eq!(*ops.ran.lock().unwrap(), ["set fallback"]);
}

#[test]
fn record_of_another_action_kind_falls_back_to_defaults() {
    let ops = MockOps::new().with_value(P, "V", RegValue::Dword(0));
    let t = tweak(vec![reg(Some(RegValue::Dword(0)))]);
    revert(&ops, &t, Some(&[Prev::Cmd { captured: None }])).unwrap();
    assert_eq!(ops.reg_get(P, "V").unwrap(), None);
}

#[test]
fn driver_settings_go_back_to_what_they_were() {
    use crate::driver::{Setting, Vendor::*};
    let ops = MockOps::new();
    let put = |v, s: &str, value, custom| {
        let mut d = ops.driver.lock().unwrap();
        d.insert((v, s.to_string()), Setting { value, custom });
    };
    put(Nvidia, "own", Some(5), false);
    put(Nvidia, "changed", Some(3), true);
    put(Amd, "antiLag", Some(0), true);
    let before = ops.driver.lock().unwrap().clone();
    let d = |vendor, setting: &str, default| Action::Driver {
        vendor,
        setting: setting.into(),
        value: 1,
        default,
    };
    let t = tweak(vec![
        d(Nvidia, "own", None),
        d(Nvidia, "changed", None),
        d(Amd, "antiLag", Some(0)),
        d(Amd, "missing", Some(0)),
    ]);
    assert_eq!(detect(&ops, &t, false), TweakState::NotApplied);
    let prev = apply(&ops, &t).unwrap();
    assert_eq!(detect(&ops, &t, true), TweakState::Applied);
    revert(&ops, &t, Some(&prev)).unwrap();
    let after = ops.driver.lock().unwrap().clone();
    let own = (Nvidia, "own".to_string());
    // Reset, not set to a copy of the driver's value.
    assert_eq!(after[&own].value, None);
    assert!(before
        .iter()
        .all(|(k, v)| *k == own || after.get(k) == Some(v)));

    let gone = tweak(vec![d(Amd, "missing", Some(0))]);
    assert_eq!(detect(&ops, &gone, false), TweakState::Unavailable);
    revert(&ops, &t, None).unwrap();
}
