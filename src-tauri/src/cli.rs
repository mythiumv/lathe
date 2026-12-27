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
    // One batch, so the run shows up in Activity > History and can be rolled back.
    let batch = crate::commands::batch_id();
    for id in ids {
        let Some(t) = catalog.iter().find(|t| t.id == id) else {
            println!("skip {id}: not in catalog");
            continue;
        };
        if t.risk == engine::Risk::Dangerous || !t.os_ok(&platform) || !t.hw_ok(&platform) {
            println!("skip {id}: Danger Zone or not compatible");
            continue;
        }
        match store.apply_in_group(ops, &catalog, t) {
            Ok(()) => {
                store.log_batch(&batch, "apply", &id, "applied from preset (CLI)");
                println!("applied {id}");
            }
            Err(e) => {
                failed += 1;
                store.log_batch(&batch, "error", &id, &e);
                println!("failed {id}: {e}");
            }
        }
    }
    i32::from(failed > 0)
}

pub const GUARD_TASK: &str = "Lathe Guard";

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// Task Scheduler XML for the Guard logon task. Plain `schtasks /Create` flags would leave the
/// AC-power-only, stop-on-battery and 3-day limit defaults on, which kills a long-lived tray process.
fn guard_task_xml(exe: &std::path::Path, user: &str) -> String {
    let user = xml_escape(user);
    format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>{user}</UserId>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>{user}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>{exe}</Command>
      <Arguments>--tray</Arguments>
    </Exec>
  </Actions>
</Task>
"#,
        exe = xml_escape(&exe.display().to_string())
    )
}

fn guard_task_args(xml_file: Option<&std::path::Path>) -> Vec<String> {
    let v: Vec<String> = match xml_file {
        Some(f) => vec![
            "/Create".into(),
            "/F".into(),
            "/TN".into(),
            GUARD_TASK.into(),
            "/XML".into(),
            f.display().to_string(),
        ],
        None => vec![
            "/Delete".into(),
            "/F".into(),
            "/TN".into(),
            GUARD_TASK.into(),
        ],
    };
    v
}

pub fn guard_task(enabled: bool) -> Result<(), String> {
    if !enabled {
        return run_schtasks(&guard_task_args(None), false);
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let user = match (std::env::var("USERDOMAIN"), std::env::var("USERNAME")) {
        (Ok(d), Ok(u)) if !d.is_empty() => format!("{d}\\{u}"),
        (_, Ok(u)) => u,
        _ => return Err("cannot determine the current user".into()),
    };
    // schtasks expects UTF-16LE with a BOM for /XML.
    let mut bytes = vec![0xFF, 0xFE];
    for u in guard_task_xml(&exe, &user).encode_utf16() {
        bytes.extend(u.to_le_bytes());
    }
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let file = std::env::temp_dir().join(format!("lathe-guard-{}-{nanos}.xml", std::process::id()));
    std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
    let r = run_schtasks(&guard_task_args(Some(&file)), true);
    let _ = std::fs::remove_file(&file);
    r
}

/// HH:MM on a 24-hour clock, the form schtasks expects.
fn valid_time(time: &str) -> bool {
    time.len() == 5 && chrono::NaiveTime::parse_from_str(time, "%H:%M").is_ok()
}

pub fn schedule(enabled: bool, frequency: &str, time: &str) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let args: Vec<String> = if enabled {
        let sc = if frequency == "weekly" {
            "WEEKLY"
        } else {
            "DAILY"
        };
        if !valid_time(time) {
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
    let run = |args: &[String]| {
        std::process::Command::new("schtasks.exe")
            .args(args)
            .creation_flags(0x0800_0000)
            .output()
            .map_err(|e| e.to_string())
    };
    let out = run(args)?;
    // Deleting a task that is already gone is fine; one that stays is not.
    let gone = || {
        let name = args.iter().skip_while(|a| *a != "/TN").nth(1);
        let query = [
            "/Query".into(),
            "/TN".into(),
            name.cloned().unwrap_or_default(),
        ];
        run(&query).is_ok_and(|o| !o.status.success())
    };
    if out.status.success() || (!enabled && gone()) {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn schedule_time_is_a_real_time() {
        for ok in ["00:00", "12:30", "23:59"] {
            assert!(super::valid_time(ok), "{ok}");
        }
        for bad in ["", "99:99", "24:00", "1:30", "12:3 ", ":::::"] {
            assert!(!super::valid_time(bad), "{bad}");
        }
    }

    #[test]
    fn guard_task_xml_has_required_settings() {
        let exe = std::path::Path::new("C:\\Lathe & Co\\lathe.exe");
        let x = super::guard_task_xml(exe, "PC\\o'neil");
        for want in [
            "<LogonTrigger>",
            "<UserId>PC\\o&apos;neil</UserId>",
            "<RunLevel>HighestAvailable</RunLevel>",
            "<LogonType>InteractiveToken</LogonType>",
            "<DisallowStartIfOnBatteries>false<",
            "<StopIfGoingOnBatteries>false<",
            "<ExecutionTimeLimit>PT0S<",
            "<MultipleInstancesPolicy>IgnoreNew<",
            "<Command>C:\\Lathe &amp; Co\\lathe.exe</Command>",
            "<Arguments>--tray</Arguments>",
        ] {
            assert!(x.contains(want), "missing {want}");
        }
    }

    #[test]
    fn guard_task_args() {
        let f = std::path::Path::new("C:\\t\\g.xml");
        let on = super::guard_task_args(Some(f));
        assert_eq!(on[0], "/Create");
        let i = on.iter().position(|a| a == "/XML").unwrap();
        assert_eq!(on[i + 1], f.display().to_string());
        assert_eq!(super::guard_task_args(None)[0], "/Delete");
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
