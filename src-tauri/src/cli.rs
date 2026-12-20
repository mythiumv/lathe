//! Headless command-line mode: scheduled maintenance and preset application.

use crate::{cleanup, engine, hardware, store::Store, sys::SystemOps};
use serde_json::Value;

pub const TASK_NAME: &str = "Lathe\\Maintenance";

fn attach_console() {
    use windows::Win32::System::Console::{AttachConsole, ATTACH_PARENT_PROCESS};
    unsafe {
        let _ = AttachConsole(ATTACH_PARENT_PROCESS);
    }
}

/// Returns Some(exit code) when the arguments selected a headless mode.
pub fn run(args: &[String], ops: &dyn SystemOps, store: &Store) -> Option<i32> {
    let first = args.get(1)?.as_str();
    if !first.starts_with("--") {
        return None;
    }
    attach_console();
    Some(match first {
        "--maintenance" => maintenance(ops, store),
        "--apply-preset" => match args.get(2) {
            Some(p) => apply_preset(ops, store, p),
            None => {
                eprintln!("usage: lathe --apply-preset <file.preset.json>");
                2
            }
        },
        "--help" | "-h" => {
            println!("Lathe {}\n  --maintenance              run scheduled cleanup\n  --apply-preset <file>      apply a .preset.json (Danger Zone tweaks are skipped)\n  --tray                     start hidden in the tray (Lathe Guard)", env!("CARGO_PKG_VERSION"));
            0
        }
        _ => return None,
    })
}

pub fn maintenance_categories(store: &Store) -> Vec<String> {
    let configured: Option<Vec<String>> = store
        .settings()
        .get("maintenanceCategories")
        .and_then(|v| serde_json::from_value(v.clone()).ok());
    configured.unwrap_or_else(|| {
        cleanup::categories()
            .into_iter()
            .filter(|c| c.safe)
            .map(|c| c.id.to_string())
            .collect()
    })
}

fn maintenance(ops: &dyn SystemOps, store: &Store) -> i32 {
    let cats = maintenance_categories(store);
    let r = cleanup::clean(&cats);
    let msg = format!(
        "Freed {:.1} MB, {} files removed, {} skipped (in use)",
        r.freed as f64 / 1_048_576.0,
        r.deleted,
        r.skipped
    );
    store.log("maintenance", &cats.join(","), &msg);
    println!("{msg}");
    toast(ops, "Lathe maintenance finished", &msg);
    0
}

pub(crate) fn toast(ops: &dyn SystemOps, title: &str, body: &str) {
    let esc = |s: &str| s.replace('\'', "''");
    let script = format!(
        "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; \
         $t = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); \
         $x = $t.GetElementsByTagName('text'); $x.Item(0).AppendChild($t.CreateTextNode('{}')) > $null; $x.Item(1).AppendChild($t.CreateTextNode('{}')) > $null; \
         [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($t))",
        esc(title),
        esc(body)
    );
    let _ = ops.run(&script);
}

/// Tweak IDs from a declarative preset. Unknown keys are ignored.
pub fn preset_ids(text: &str) -> Result<Vec<String>, String> {
    let v: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
    let arr = v
        .get("tweaks")
        .and_then(Value::as_array)
        .ok_or("preset has no tweaks array")?;
    Ok(arr
        .iter()
        .filter_map(|t| t.as_str().or_else(|| t.get("id").and_then(Value::as_str)))
        .map(String::from)
        .collect())
}

fn apply_preset(ops: &dyn SystemOps, store: &Store, path: &str) -> i32 {
    let text = match std::fs::read_to_string(path) {
        Ok(t) => t,
        Err(e) => {
            eprintln!("cannot read {path}: {e}");
            return 1;
        }
    };
    let ids = match preset_ids(&text) {
        Ok(i) => i,
        Err(e) => {
            eprintln!("invalid preset: {e}");
            return 1;
        }
    };
    let catalog = engine::load_catalog();
    let platform = hardware::platform(&hardware::detect(ops));
    let mut failed = 0;
    for id in ids {
        let Some(t) = catalog.iter().find(|t| t.id == id) else {
            println!("skip {id}: not in catalog");
            continue;
        };
        if t.risk == engine::Risk::Dangerous || !t.os_ok(&platform) || !t.hw_ok(&platform) {
            println!("skip {id}: Danger Zone or not compatible");
            continue;
        }
        match store.apply_tweak(ops, t) {
            Ok(()) => {
                store.log("apply", &id, "applied from preset (CLI)");
                println!("applied {id}");
            }
            Err(e) => {
                failed += 1;
                store.log("error", &id, &e.to_string());
                println!("failed {id}: {e}");
            }
        }
    }
    i32::from(failed > 0)
}

pub const GUARD_TASK: &str = "Lathe Guard";

fn guard_task_args(exe: &std::path::Path, enabled: bool) -> Vec<String> {
    let tr = format!("\"{}\" --tray", exe.display());
    let v: Vec<&str> = if enabled {
        vec![
            "/Create", "/F", "/TN", GUARD_TASK, "/TR", &tr, "/SC", "ONLOGON", "/RL", "HIGHEST",
        ]
    } else {
        vec!["/Delete", "/F", "/TN", GUARD_TASK]
    };
    v.into_iter().map(String::from).collect()
}

pub fn guard_task(enabled: bool) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    run_schtasks(&guard_task_args(&exe, enabled), enabled)
}

pub fn schedule(enabled: bool, frequency: &str, time: &str) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let args: Vec<String> = if enabled {
        let sc = if frequency == "weekly" {
            "WEEKLY"
        } else {
            "DAILY"
        };
        if !time.chars().all(|c| c.is_ascii_digit() || c == ':') || time.len() != 5 {
            return Err("time must be HH:MM".into());
        }
        vec![
            "/Create".into(),
            "/F".into(),
            "/TN".into(),
            TASK_NAME.into(),
            "/TR".into(),
            format!("\"{}\" --maintenance", exe.display()),
            "/SC".into(),
            sc.into(),
            "/ST".into(),
            time.into(),
            "/RL".into(),
            "HIGHEST".into(),
        ]
    } else {
        vec![
            "/Delete".into(),
            "/F".into(),
            "/TN".into(),
            TASK_NAME.into(),
        ]
    };
    run_schtasks(&args, enabled)
}

fn run_schtasks(args: &[String], enabled: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new("schtasks.exe")
        .args(args)
        .creation_flags(0x0800_0000)
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() || !enabled {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn guard_task_args() {
        let exe = std::path::Path::new("C:\\Lathe\\lathe.exe");
        let on = super::guard_task_args(exe, true);
        assert!(on.contains(&"ONLOGON".to_string()) && on.contains(&"HIGHEST".to_string()));
        let i = on.iter().position(|a| a == "/TR").unwrap();
        assert!(on[i + 1].ends_with("--tray"));
        assert_eq!(super::guard_task_args(exe, false)[0], "/Delete");
    }

    #[test]
    fn preset_ids_accepts_strings_and_objects_only() {
        let ids = super::preset_ids(
            r#"{"tweaks":["a",{"id":"b","params":{}},{"cmd":"rm"}],"script":"x"}"#,
        )
        .unwrap();
        assert_eq!(ids, vec!["a", "b"]);
        assert!(super::preset_ids("{}").is_err());
    }
}
