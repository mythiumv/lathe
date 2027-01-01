//! Tauri command layer. Heavy work runs on the blocking pool so the UI never
//! waits on PowerShell, WMI or the file system.

use crate::engine::{self, Platform, Risk, Tweak, TweakState};
use crate::hardware::Hardware;
use crate::monitor::Monitor;
use crate::store::Store;
use crate::sys::SystemOps;
use crate::{apps, bench, changes, cleanup, cli, games, net, profiles, siege, startup};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

pub struct App {
    pub ops: Arc<dyn SystemOps>,
    pub catalog: Arc<Vec<Tweak>>,
    pub store: Arc<Store>,
    pub hardware: Hardware,
    pub platform: Platform,
    pub monitor: Mutex<Option<Monitor>>,
    pub admin: bool,
    /// Serializes apply/revert batches.
    pub busy: tokio::sync::Mutex<()>,
}

type R<T> = Result<T, String>;

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> R<T> {
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: &'static str,
    portable: bool,
    admin: bool,
    data_dir: String,
    hardware: Hardware,
}

#[tauri::command]
pub fn app_info(app: State<'_, App>) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        portable: app.store.portable,
        admin: app.admin,
        data_dir: app.store.dir.to_string_lossy().into_owned(),
        hardware: app.hardware.clone(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TweakView {
    #[serde(flatten)]
    tweak: Tweak,
    os_ok: bool,
    hw_ok: bool,
    /// Can be switched while a linked game starts.
    live: bool,
}

#[tauri::command]
pub fn list_tweaks(app: State<'_, App>) -> Vec<TweakView> {
    app.catalog
        .iter()
        .map(|t| TweakView {
            os_ok: t.os_ok(&app.platform),
            hw_ok: t.hw_ok(&app.platform),
            live: games::live(t, &app.platform),
            tweak: t.clone(),
        })
        .collect()
}

#[tauri::command]
pub async fn tweak_states(app: State<'_, App>) -> R<HashMap<String, TweakState>> {
    observe(&app).await
}

/// Reads the state of every tweak, and notes what changed if Windows was updated.
pub async fn observe(app: &App) -> R<HashMap<String, TweakState>> {
    let (ops, cat, store, p) = (
        app.ops.clone(),
        app.catalog.clone(),
        app.store.clone(),
        app.platform.clone(),
    );
    blocking(move || {
        ops.refresh();
        ops.prefetch(&engine::detect_scripts(cat.iter().filter(|t| t.os_ok(&p))));
        let states: HashMap<_, _> = cat
            .iter()
            .map(|t| {
                let s = if t.os_ok(&p) {
                    engine::detect(ops.as_ref(), t, store.record(&t.id).is_some())
                } else {
                    TweakState::Unavailable
                };
                (t.id.clone(), s)
            })
            .collect();
        let (build, ubr) = crate::hardware::build_number(ops.as_ref());
        changes::observe(&store, &format!("{build}.{ubr}"), &states);
        states
    })
    .await
}

#[tauri::command]
pub async fn plan_tweaks(
    app: State<'_, App>,
    ids: Vec<String>,
) -> R<HashMap<String, Vec<engine::Change>>> {
    let (ops, cat) = (app.ops.clone(), app.catalog.clone());
    blocking(move || {
        ops.refresh();
        cat.iter()
            .filter(|t| ids.contains(&t.id))
            .map(|t| (t.id.clone(), engine::plan(ops.as_ref(), t)))
            .collect()
    })
    .await
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    index: usize,
    total: usize,
    id: String,
    ok: bool,
    error: Option<String>,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BatchResult {
    ok: Vec<String>,
    failed: Vec<(String, String)>,
    restore_point: Option<String>,
    /// Set when a requested restore point failed and the batch went ahead without one.
    restore_point_error: Option<String>,
}

/// An ID shared by the log entries of one apply or revert call.
pub(crate) fn batch_id() -> String {
    chrono::Utc::now().format("%Y%m%dT%H%M%S%.3f").to_string()
}

/// Look up catalog tweaks by ID. Unknown IDs are reported as failed instead of
/// being skipped, so the caller's counts add up.
fn find_tweaks<'a>(cat: &'a [Tweak], ids: &[String], res: &mut BatchResult) -> Vec<&'a Tweak> {
    ids.iter()
        .filter_map(|id| {
            let t = cat.iter().find(|t| &t.id == id);
            if t.is_none() {
                res.failed.push((id.clone(), "unknown tweak".into()));
            }
            t
        })
        .collect()
}

fn restore_point_script(desc: &str) -> String {
    format!(
        "$k = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\SystemRestore'; \
         $old = (Get-ItemProperty $k -Name SystemRestorePointCreationFrequency -ErrorAction SilentlyContinue).SystemRestorePointCreationFrequency; \
         Set-ItemProperty $k -Name SystemRestorePointCreationFrequency -Value 0 -Type DWord; \
         try {{ Enable-ComputerRestore -Drive \"$env:SystemDrive\\\" -ErrorAction SilentlyContinue; \
               Checkpoint-Computer -Description '{}' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop }} \
         finally {{ if ($null -eq $old) {{ Remove-ItemProperty $k -Name SystemRestorePointCreationFrequency -ErrorAction SilentlyContinue }} \
                   else {{ Set-ItemProperty $k -Name SystemRestorePointCreationFrequency -Value $old }} }}",
        desc.replace('\'', "''").chars().take(200).collect::<String>()
    )
}

fn make_restore_point(ops: &dyn SystemOps, store: &Store, desc: &str) -> R<()> {
    let r = ops
        .run(&restore_point_script(desc))
        .map(|_| ())
        .map_err(|e| e.to_string());
    match &r {
        Ok(()) => store.log("restore", desc, "restore point created"),
        Err(e) => store.log("error", "restore point", e),
    }
    r
}

/// Restart Explorer so taskbar, Start and Explorer tweaks show up. Windows
/// relaunches the shell itself as the signed-in user (AutoRestartShell);
/// starting it from here would run it elevated.
#[tauri::command]
pub async fn restart_explorer(app: State<'_, App>) -> R<()> {
    let (ops, store) = (app.ops.clone(), app.store.clone());
    blocking(move || {
        ops.run("Stop-Process -Name explorer -Force -ErrorAction Stop")
            .map_err(|e| e.to_string())?;
        store.log("explorer", "explorer", "restarted");
        Ok(())
    })
    .await?
}

#[tauri::command]
pub async fn create_restore_point(app: State<'_, App>, description: String) -> R<()> {
    let (ops, store) = (app.ops.clone(), app.store.clone());
    blocking(move || make_restore_point(ops.as_ref(), &store, &description)).await?
}

/// Apply tweaks in order, streaming progress. Danger Zone tweaks require the
/// zone to be unlocked and `allow_dangerous`; the first one forces a restore point.
#[tauri::command]
pub async fn apply_tweaks(
    app: State<'_, App>,
    ids: Vec<String>,
    dry_run: bool,
    allow_dangerous: bool,
    restore_point: bool,
    batch: Option<String>,
    on_progress: Channel<Progress>,
) -> R<BatchResult> {
    let _guard = app.busy.lock().await;
    let (ops, cat, store, p) = (
        app.ops.clone(),
        app.catalog.clone(),
        app.store.clone(),
        app.platform.clone(),
    );
    blocking(move || {
        let mut res = BatchResult::default();
        let tweaks = find_tweaks(&cat, &ids, &mut res);
        let has_danger = tweaks.iter().any(|t| t.risk == Risk::Dangerous);
        if has_danger && !(allow_dangerous && store.setting_bool("dangerUnlocked")) {
            return Err("Danger Zone tweaks require the Danger Zone to be unlocked.".to_string());
        }
        if !dry_run && (restore_point || (has_danger && !store.setting_bool("dangerRestoreDone"))) {
            let desc = if has_danger {
                "Lathe: before Danger Zone change"
            } else {
                "Lathe: before applying tweaks"
            };
            match make_restore_point(ops.as_ref(), &store, desc) {
                Ok(()) => {
                    res.restore_point = Some(desc.into());
                    if has_danger {
                        store.patch_settings(json!({ "dangerRestoreDone": true }));
                    }
                }
                Err(e) if has_danger => {
                    return Err(format!(
                        "A restore point is required before Danger Zone changes: {e}"
                    ))
                }
                Err(e) => res.restore_point_error = Some(e),
            }
        }
        let total = tweaks.len();
        let batch = batch.unwrap_or_else(batch_id);
        for (index, t) in tweaks.into_iter().enumerate() {
            let r = if !t.os_ok(&p) {
                Err("not supported on this Windows build".to_string())
            } else if dry_run {
                let plan = engine::plan(ops.as_ref(), t);
                store.log(
                    "dry-run",
                    &t.id,
                    &serde_json::to_string(&plan).unwrap_or_default(),
                );
                Ok(())
            } else {
                match store.apply_in_group(ops.as_ref(), &cat, t) {
                    Ok(()) => {
                        store.log_batch(&batch, "apply", &t.id, "applied");
                        Ok(())
                    }
                    Err(e) => {
                        store.log_batch(&batch, "error", &t.id, &format!("apply failed: {e}"));
                        Err(e)
                    }
                }
            };
            let _ = on_progress.send(Progress {
                index,
                total,
                id: t.id.clone(),
                ok: r.is_ok(),
                error: r.clone().err(),
            });
            match r {
                Ok(()) => res.ok.push(t.id.clone()),
                Err(e) => res.failed.push((t.id.clone(), e)),
            }
        }
        Ok(res)
    })
    .await?
}

#[tauri::command]
pub async fn revert_tweaks(
    app: State<'_, App>,
    ids: Vec<String>,
    batch: Option<String>,
    on_progress: Channel<Progress>,
) -> R<BatchResult> {
    let _guard = app.busy.lock().await;
    let (ops, cat, store) = (app.ops.clone(), app.catalog.clone(), app.store.clone());
    blocking(move || {
        let mut res = BatchResult::default();
        let tweaks = find_tweaks(&cat, &ids, &mut res);
        let total = tweaks.len();
        let batch = batch.unwrap_or_else(batch_id);
        for (index, t) in tweaks.into_iter().enumerate() {
            let r = store.revert_tweak(ops.as_ref(), &cat, t);
            match &r {
                Ok(how) => store.log_batch(&batch, "revert", &t.id, how),
                Err(e) => store.log_batch(&batch, "error", &t.id, &format!("revert failed: {e}")),
            }
            let _ = on_progress.send(Progress {
                index,
                total,
                id: t.id.clone(),
                ok: r.is_ok(),
                error: r.clone().err(),
            });
            match r {
                Ok(_) => res.ok.push(t.id.clone()),
                Err(e) => res.failed.push((t.id.clone(), e)),
            }
        }
        res
    })
    .await
}

#[tauri::command]
pub fn change_log(app: State<'_, App>) -> Value {
    serde_json::to_value(app.store.changes()).unwrap_or_default()
}

#[tauri::command]
pub fn get_settings(app: State<'_, App>) -> Value {
    let mut s = app.store.settings();
    // The unlock flag is only changed through unlock_danger.
    if let Some(o) = s.as_object_mut() {
        o.remove("dangerRestoreDone");
    }
    s
}

#[tauri::command]
pub fn set_settings(handle: AppHandle, app: State<'_, App>, mut patch: Value) -> Value {
    let mut menu = false;
    if let Some(o) = patch.as_object_mut() {
        o.remove("dangerUnlocked");
        o.remove("dangerRestoreDone");
        o.remove("gameSession");
        menu = o.contains_key("profiles") || o.contains_key("activeProfile");
    }
    let s = app.store.patch_settings(patch);
    if menu {
        crate::refresh_tray_menu(&handle);
    }
    s
}

/// Switch profile from the tray, following the dry run and restore point
/// settings. The result is a Windows notification, as no window may be open.
pub async fn profile_switch(app: &App, id: String) {
    let _guard = app.busy.lock().await;
    let (ops, cat, store, p) = (
        app.ops.clone(),
        app.catalog.clone(),
        app.store.clone(),
        app.platform.clone(),
    );
    let _ = blocking(move || {
        let settings = store.settings();
        let Some(target) = profiles::find(&settings, &id) else {
            return;
        };
        if store.setting_bool("dryRun") {
            let body = "Dry run is on in Settings, so nothing was changed.";
            return cli::toast(ops.as_ref(), "Lathe", body);
        }
        // The window only saves settings that were changed; the default is on.
        let restore = settings.get("restoreBeforeBatch") != Some(&json!(false));
        let r = profiles::switch(ops.as_ref(), &cat, &store, &p, &target, || {
            if restore {
                // A failure is logged, and the switch goes ahead as in the window.
                let _ = make_restore_point(ops.as_ref(), &store, "Lathe: before switching profile");
            }
        });
        let mut body = format!("{} applied, {} reverted", r.applied.len(), r.reverted.len());
        if !r.failed.is_empty() {
            body += &format!(", {} failed (see Activity)", r.failed.len());
        }
        let restart = |t: &&Tweak| {
            t.reboot != engine::Reboot::None
                && (r.applied.contains(&t.id) || r.reverted.contains(&t.id))
        };
        if cat.iter().any(|t| restart(&t)) {
            body += ". Some changes show after you restart the PC.";
        }
        cli::toast(ops.as_ref(), &format!("Switched to {}", target.name), &body);
    })
    .await;
}

/// One look at the running programs; true when a game session began or ended.
pub async fn games_tick(app: &App, misses: u8) -> (bool, u8) {
    let settings = app.store.settings();
    if !games::linked(&settings) && games::session(&settings).is_none() {
        return (false, 0);
    }
    let _guard = app.busy.lock().await;
    let (ops, cat, store, p) = (
        app.ops.clone(),
        app.catalog.clone(),
        app.store.clone(),
        app.platform.clone(),
    );
    blocking(move || {
        let mut m = misses;
        let changed = games::tick(ops.as_ref(), &cat, &store, &p, &games::running(), &mut m);
        (changed, m)
    })
    .await
    .unwrap_or((false, misses))
}

/// Lathe has to keep running in the tray and start at sign-in.
pub fn background(settings: &Value) -> bool {
    settings.pointer("/guard/enabled") == Some(&json!(true)) || games::linked(settings)
}

/// Match the sign-in task and the tray to the linked games. Called after the
/// window saved a profile's games.
#[tauri::command]
pub async fn games_sync(handle: AppHandle, app: State<'_, App>) -> R<()> {
    let store = app.store.clone();
    let on = blocking(move || {
        let on = background(&store.settings());
        cli::guard_task(on).map(|()| on)
    })
    .await??;
    if on {
        crate::ensure_tray(&handle);
    } else {
        handle.remove_tray_by_id("guard");
    }
    Ok(())
}

pub const DANGER_PHRASE: &str = "I understand the risks";

#[tauri::command]
pub fn unlock_danger(app: State<'_, App>, phrase: String, unlock: bool) -> R<()> {
    if unlock && phrase.trim() != DANGER_PHRASE {
        return Err("Confirmation phrase does not match.".into());
    }
    app.store
        .patch_settings(json!({ "dangerUnlocked": unlock }));
    app.store.log(
        "danger",
        "danger-zone",
        if unlock { "unlocked" } else { "locked" },
    );
    Ok(())
}

#[tauri::command]
pub fn activity_log(app: State<'_, App>, limit: usize) -> Vec<Value> {
    app.store.activity(limit.min(5000))
}

#[tauri::command]
pub fn network_log(app: State<'_, App>) -> Vec<Value> {
    app.store.network()
}

#[tauri::command]
pub async fn monitor_sample(app: State<'_, App>) -> R<crate::monitor::Sample> {
    let app = app.inner();
    let mut m = app.monitor.lock().map_err(|e| e.to_string())?;
    Ok(m.get_or_insert_with(Monitor::new).sample())
}

#[tauri::command]
pub async fn cleanup_scan() -> R<Vec<cleanup::ScanResult>> {
    blocking(cleanup::scan).await
}

#[tauri::command]
pub async fn cleanup_files(id: String) -> R<Vec<cleanup::FileEntry>> {
    blocking(move || {
        cleanup::find(&id)
            .map(|c| cleanup::files(&c))
            .unwrap_or_default()
    })
    .await
}

#[tauri::command]
pub async fn cleanup_run(app: State<'_, App>, ids: Vec<String>) -> R<cleanup::CleanResult> {
    let store = app.store.clone();
    blocking(move || {
        let r = cleanup::clean(&ids);
        store.log(
            "cleanup",
            &ids.join(","),
            &format!(
                "freed {} bytes, {} files, {} skipped",
                r.freed, r.deleted, r.skipped
            ),
        );
        r
    })
    .await
}

#[tauri::command]
pub async fn startup_list(app: State<'_, App>) -> R<Vec<startup::Entry>> {
    let ops = app.ops.clone();
    blocking(move || startup::list(ops.as_ref())).await
}

#[tauri::command]
pub async fn startup_tasks(app: State<'_, App>) -> R<Vec<startup::Entry>> {
    let ops = app.ops.clone();
    blocking(move || startup::list_tasks(ops.as_ref())).await
}

#[tauri::command]
pub async fn startup_set(app: State<'_, App>, id: String, enabled: bool) -> R<()> {
    let (ops, store) = (app.ops.clone(), app.store.clone());
    blocking(move || {
        let entries = if id.starts_with("task|") {
            startup::list_tasks(ops.as_ref())
        } else {
            startup::list(ops.as_ref())
        };
        let e = entries
            .iter()
            .find(|e| e.id == id)
            .ok_or("startup entry not found")?;
        startup::set_enabled(ops.as_ref(), e, enabled)?;
        store.log(
            "startup",
            &e.name,
            if enabled { "enabled" } else { "disabled" },
        );
        Ok(())
    })
    .await?
}

#[tauri::command]
pub async fn bench_run(app: State<'_, App>, label: String, on_progress: Channel<u32>) -> R<Value> {
    let (ops, store) = (app.ops.clone(), app.store.clone());
    blocking(move || {
        let items = startup::list(ops.as_ref())
            .iter()
            .filter(|e| e.enabled)
            .count();
        let mut snap = bench::run(ops.as_ref(), &store.dir, items, |p| {
            let _ = on_progress.send(p);
        });
        snap["label"] = json!(label.chars().take(60).collect::<String>());
        let mut list = store.benchmarks();
        list.push(snap.clone());
        store.save_benchmarks(&list);
        snap
    })
    .await
}

#[tauri::command]
pub fn bench_list(app: State<'_, App>) -> Vec<Value> {
    app.store.benchmarks()
}

#[tauri::command]
pub fn bench_delete(app: State<'_, App>, ts: String) {
    let list: Vec<Value> = app
        .store
        .benchmarks()
        .into_iter()
        .filter(|b| b["ts"] != json!(ts))
        .collect();
    app.store.save_benchmarks(&list);
}

#[tauri::command]
pub async fn schedule_set(
    app: State<'_, App>,
    enabled: bool,
    frequency: String,
    time: String,
) -> R<()> {
    let store = app.store.clone();
    blocking(move || {
        cli::schedule(enabled, &frequency, &time)?;
        store.patch_settings(
            json!({ "maintenance": { "enabled": enabled, "frequency": frequency, "time": time } }),
        );
        store.log(
            "schedule",
            cli::TASK_NAME,
            if enabled { "registered" } else { "removed" },
        );
        Ok(())
    })
    .await?
}

/// Who asked for a Guard check. Decides whether it may wait for a running batch
/// and what it tells the user.
#[derive(Clone, Copy, PartialEq)]
pub enum GuardRun {
    /// The 6-hour timer: skipped while a batch runs, silent about old findings.
    Timer,
    /// "Check now" in the tray: always answers with a notification.
    Tray,
    /// "Check now" in the window, which shows the result itself.
    Window,
}

/// Runs one Guard check; None when it was skipped or failed.
pub async fn guard_run(app: &App, from: GuardRun) -> Option<crate::guard::GuardReport> {
    let _guard = if from != GuardRun::Timer {
        app.busy.lock().await
    } else {
        app.busy.try_lock().ok()?
    };
    let (ops, cat, store, p) = (
        app.ops.clone(),
        app.catalog.clone(),
        app.store.clone(),
        app.platform.clone(),
    );
    blocking(move || {
        let auto = store
            .settings()
            .pointer("/guard/mode")
            .and_then(Value::as_str)
            == Some("auto");
        let r = crate::guard::check(ops.as_ref(), &cat, &store, &p, auto);
        match from {
            GuardRun::Window => {}
            GuardRun::Tray => crate::guard::notify(ops.as_ref(), &r, auto, true),
            GuardRun::Timer if crate::guard::is_news(&store, &r) => {
                crate::guard::notify(ops.as_ref(), &r, auto, false)
            }
            GuardRun::Timer => {}
        }
        r
    })
    .await
    .ok()
}

#[tauri::command]
pub async fn guard_check(app: State<'_, App>) -> R<crate::guard::GuardReport> {
    guard_run(&app, GuardRun::Window)
        .await
        .ok_or_else(|| "Guard check failed".into())
}

#[tauri::command]
pub async fn guard_set(
    handle: AppHandle,
    app: State<'_, App>,
    enabled: bool,
    mode: String,
) -> R<()> {
    if mode != "auto" && mode != "ask" {
        return Err("mode must be auto or ask".into());
    }
    let store = app.store.clone();
    let on = blocking(move || {
        // A linked game needs the tray and the sign-in start too.
        let on = enabled || games::linked(&store.settings());
        cli::guard_task(on)?;
        store.patch_settings(json!({ "guard": { "enabled": enabled, "mode": mode } }));
        store.log(
            "schedule",
            cli::GUARD_TASK,
            if on { "registered" } else { "removed" },
        );
        Ok::<bool, String>(on)
    })
    .await??;
    if on {
        crate::ensure_tray(&handle);
    } else {
        handle.remove_tray_by_id("guard");
    }
    Ok(())
}

#[tauri::command]
pub fn set_backdrop(app: AppHandle, kind: String, dark: bool) -> R<()> {
    use window_vibrancy::*;
    let w = app.get_webview_window("main").ok_or("no window")?;
    let _ = clear_mica(&w);
    let _ = clear_acrylic(&w);
    match kind.as_str() {
        "mica" => apply_mica(&w, Some(dark)).map_err(|e| e.to_string()),
        "acrylic" => apply_acrylic(
            &w,
            Some(if dark {
                (18, 18, 22, 160)
            } else {
                (245, 245, 248, 160)
            }),
        )
        .map_err(|e| e.to_string()),
        _ => Ok(()),
    }
}

#[tauri::command]
pub async fn read_text_file(path: String) -> R<String> {
    let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if meta.len() > 2 * 1024 * 1024 {
        return Err("file is larger than 2 MB".into());
    }
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn write_text_file(path: String, contents: String) -> R<()> {
    std::fs::write(path, contents).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn gallery_fetch(app: State<'_, App>, url: String) -> R<String> {
    if !app.store.setting_bool("galleryEnabled") {
        return Err("The community gallery is turned off in Settings.".into());
    }
    if !url.starts_with("https://raw.githubusercontent.com/") {
        return Err("Gallery files are only fetched from raw.githubusercontent.com.".into());
    }
    net::get_text(&app.store, &url, "community gallery").await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    version: String,
    notes: Option<String>,
    download_url: String,
}

const RELEASES: &str = "https://github.com/mythiumv/lathe/releases/latest";

#[tauri::command]
pub async fn update_check(app: AppHandle, state: State<'_, App>) -> R<Option<UpdateInfo>> {
    use tauri_plugin_updater::UpdaterExt;
    if state.store.setting_str("updates").as_deref() == Some("off") {
        return Err("Updates are turned off in Settings.".into());
    }
    let url = format!("{RELEASES}/download/latest.json");
    let res = app.updater().map_err(|e| e.to_string())?.check().await;
    let result = match &res {
        Ok(Some(u)) => format!("update {} available", u.version),
        Ok(None) => "up to date".into(),
        Err(e) => format!("error: {e}"),
    };
    state
        .store
        .log_network("GET", &url, "update check", &result);
    let update = res.map_err(|e| e.to_string())?;
    Ok(update.map(|u| UpdateInfo {
        version: u.version.clone(),
        notes: u.body.clone(),
        download_url: RELEASES.into(),
    }))
}

#[tauri::command]
pub async fn update_install(
    app: AppHandle,
    state: State<'_, App>,
    on_progress: Channel<u64>,
) -> R<()> {
    use tauri_plugin_updater::UpdaterExt;
    if state.store.portable {
        return Err("The portable build does not update itself. Download the new version from the releases page.".into());
    }
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let Some(update) = update else { return Ok(()) };
    state.store.log_network(
        "GET",
        update.download_url.as_ref(),
        "update download",
        "started",
    );
    let mut got = 0u64;
    update
        .download_and_install(
            |chunk, _| {
                got += chunk as u64;
                let _ = on_progress.send(got);
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
}

const NO_WINGET: &str = "winget is not installed. Install App Installer from the Microsoft Store.";

fn winget(
    args: &[String],
    limit: std::time::Duration,
    out: std::process::Stdio,
) -> Result<i32, String> {
    use std::os::windows::process::CommandExt;
    let mut cmd = std::process::Command::new("winget");
    cmd.args(args).creation_flags(0x0800_0000);
    apps::run_with_deadline(&mut cmd, limit, out).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            NO_WINGET.to_string()
        } else if e.kind() == std::io::ErrorKind::TimedOut {
            "timed out".to_string()
        } else {
            e.to_string()
        }
    })
}

#[tauri::command]
pub fn list_apps() -> Vec<apps::AppEntry> {
    apps::load_apps()
}

/// Catalog apps installed now, from `winget export` (read-only).
#[tauri::command]
pub async fn apps_updates(_app: State<'_, App>) -> R<Vec<apps::Update>> {
    blocking(|| {
        let file = winget_file();
        let out = std::fs::File::create(&file).map_err(|e| e.to_string())?;
        let args = [
            "upgrade",
            "--accept-source-agreements",
            "--disable-interactivity",
        ]
        .map(String::from);
        let code = winget(&args, std::time::Duration::from_secs(120), out.into());
        let table = std::fs::read(&file);
        let _ = std::fs::remove_file(&file);
        code?;
        let table = table.map_err(|e| e.to_string())?;
        Ok(apps::updates(
            &String::from_utf8_lossy(&table),
            &apps::load_apps(),
        ))
    })
    .await?
}

/// A new temporary file name for winget's output.
fn winget_file() -> std::path::PathBuf {
    static SEQ: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
    let seq = SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    std::env::temp_dir().join(format!("lathe-winget-{}-{seq}.json", std::process::id()))
}

#[tauri::command]
pub async fn apps_installed(_app: State<'_, App>) -> R<Vec<String>> {
    blocking(|| {
        let file = winget_file();
        let args = [
            "export".to_string(),
            "-o".into(),
            file.to_string_lossy().into_owned(),
            "--accept-source-agreements".into(),
            "--disable-interactivity".into(),
        ];
        let code = winget(
            &args,
            std::time::Duration::from_secs(120),
            std::process::Stdio::null(),
        );
        let json = std::fs::read_to_string(&file);
        let _ = std::fs::remove_file(&file);
        code?;
        // winget export can exit non-zero yet still write the file; no file means nothing to read.
        let json = json.map_err(|e| format!("winget export failed: {e}"))?;
        apps::installed_ids(&json, &apps::load_apps())
    })
    .await?
}

#[tauri::command]
pub async fn apps_run(
    app: State<'_, App>,
    action: String,
    ids: Vec<String>,
    on_progress: Channel<Progress>,
) -> R<BatchResult> {
    let _guard = app.busy.lock().await;
    let store = app.store.clone();
    blocking(move || {
        apps::validate(&ids, &apps::load_apps())?;
        let mut res = BatchResult::default();
        let total = ids.len();
        for (index, id) in ids.into_iter().enumerate() {
            let r = apps::winget_args(&action, &id)
                .and_then(|a| {
                    winget(
                        &a,
                        std::time::Duration::from_secs(30 * 60),
                        std::process::Stdio::null(),
                    )
                })
                .and_then(|code| apps::outcome(&action, code));
            let (kind, msg) = match &r {
                Ok(m) => ("app", format!("{action}: {m}")),
                Err(e) => ("error", format!("{action} failed: {e}")),
            };
            store.log(kind, &id, &msg);
            let _ = on_progress.send(Progress {
                index,
                total,
                id: id.clone(),
                ok: r.is_ok(),
                error: r.clone().err(),
            });
            match r {
                Ok(_) => res.ok.push(id),
                Err(e) => res.failed.push((id, e)),
            }
        }
        Ok(res)
    })
    .await?
}

#[derive(Serialize)]
pub struct Siege {
    values: std::collections::BTreeMap<String, String>,
    running: bool,
    undo: usize,
    reports: Vec<siege::Report>,
}

fn documents(handle: &AppHandle) -> R<std::path::PathBuf> {
    handle.path().document_dir().map_err(|e| e.to_string())
}

fn siege_record(store: &Store) -> siege::Undo {
    let record = store.settings()["siege"].clone();
    serde_json::from_value(record).unwrap_or_default()
}

/// Siege's settings and benchmark reports; None when it was never played here.
#[tauri::command]
pub async fn siege_read(handle: AppHandle, app: State<'_, App>) -> R<Option<Siege>> {
    let store = app.store.clone();
    let docs = documents(&handle)?;
    blocking(move || {
        let Some(path) = siege::find(&docs) else {
            return Ok(None);
        };
        let values = siege::read(&std::fs::read_to_string(&path).map_err(|e| e.to_string())?);
        let undo = siege_record(&store);
        Ok(Some(Siege {
            undo: if undo.path == path {
                siege::back(&undo, &values).len()
            } else {
                0
            },
            values,
            running: siege::is_running(&games::running()),
            reports: siege::reports(&docs),
        }))
    })
    .await?
}

#[tauri::command]
pub async fn siege_apply(
    handle: AppHandle,
    app: State<'_, App>,
    changes: std::collections::BTreeMap<String, String>,
) -> R<()> {
    siege_write(handle, app, Some(changes)).await
}

/// Put back what `siege_apply` changed.
#[tauri::command]
pub async fn siege_undo(handle: AppHandle, app: State<'_, App>) -> R<()> {
    siege_write(handle, app, None).await
}

async fn siege_write(
    handle: AppHandle,
    app: State<'_, App>,
    changes: Option<std::collections::BTreeMap<String, String>>,
) -> R<()> {
    let _guard = app.busy.lock().await;
    let store = app.store.clone();
    let docs = documents(&handle)?;
    blocking(move || {
        if siege::is_running(&games::running()) {
            return Err("Close Siege first. It overwrites its settings when it exits.".to_string());
        }
        let path = siege::find(&docs).ok_or("Siege's settings file was not found")?;
        let err = |e: std::io::Error| e.to_string();
        let text = std::fs::read_to_string(&path).map_err(err)?;
        let now = siege::read(&text);
        let mut undo = siege_record(&store);
        let (set, kind) = match changes {
            Some(c) => {
                siege::remember(&mut undo, &path, &now, &c);
                (c, "apply")
            }
            None if undo.path == path => {
                let c = siege::back(&undo, &now);
                undo = Default::default();
                (c, "revert")
            }
            None => return Err("There is nothing to undo for this account".to_string()),
        };
        let new = siege::write(&text, &set)?;
        if kind == "apply" {
            std::fs::write(store.dir.join("siege-backup.ini"), &text).map_err(err)?;
            // Saved first, so a crash cannot leave changes without a way back.
            store.patch_settings(json!({ "siege": undo }));
        }
        crate::store::write_atomic(&path, &new).map_err(err)?;
        if kind == "revert" {
            store.patch_settings(json!({ "siege": undo }));
        }
        let list: Vec<String> = set.iter().map(|(k, v)| format!("{k}={v}")).collect();
        store.log(
            "game",
            "Rainbow Six Siege",
            &format!("{kind}: {}", list.join(", ")),
        );
        Ok(())
    })
    .await?
}

/// Starts Siege through Explorer, so that it does not inherit Lathe's rights.
#[tauri::command]
pub fn siege_launch(app: State<'_, App>) -> R<()> {
    let steam = app
        .ops
        .reg_get("HKCU\\Software\\Valve\\Steam\\Apps\\359550", "Installed")
        .is_ok_and(|v| v == Some(crate::sys::RegValue::Dword(1)));
    let url = if steam {
        "steam://rungameid/359550"
    } else {
        "uplay://launch/635/0"
    };
    std::process::Command::new("explorer.exe")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
