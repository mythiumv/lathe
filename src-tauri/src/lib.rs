//! Lathe: reversible Windows tweaking, debloating and optimization.

pub mod apps;
pub mod bench;
pub mod changes;
pub mod cleanup;
pub mod cli;
pub mod commands;
pub mod driver;
pub mod engine;
pub mod games;
pub mod gpu;
pub mod guard;
pub mod hardware;
pub mod monitor;
pub mod net;
pub mod profiles;
pub mod siege;
pub mod startup;
pub mod store;
pub mod sys;

use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::menu::{CheckMenuItemBuilder, Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};

fn is_admin() -> bool {
    unsafe { windows::Win32::UI::Shell::IsUserAnAdmin().as_bool() }
}

fn guard_enabled(app: &AppHandle) -> bool {
    app.state::<commands::App>()
        .store
        .settings()
        .pointer("/guard/enabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
}

fn background(app: &AppHandle) -> bool {
    commands::background(&app.state::<commands::App>().store.settings())
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

async fn guard_tick(app: &AppHandle, from: commands::GuardRun) {
    commands::guard_run(&app.state::<commands::App>(), from).await;
}

fn tray_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let settings = app.state::<commands::App>().store.settings();
    let mut menu = MenuBuilder::new(app)
        .item(&MenuItemBuilder::with_id("open", "Open Lathe").build(app)?)
        .item(&MenuItemBuilder::with_id("check", "Check now").build(app)?);
    let profiles = profiles::list(&settings);
    if !profiles.is_empty() {
        let mut sub = SubmenuBuilder::new(app, "Switch profile");
        for p in profiles {
            // A single & would underline the next letter.
            let name = p.name.replace('&', "&&");
            sub = sub.item(
                &CheckMenuItemBuilder::with_id(format!("profile:{}", p.id), name)
                    .checked(profiles::active(&settings) == Some(&p.id))
                    .build(app)?,
            );
        }
        menu = menu.item(&sub.build()?);
    }
    menu.item(&MenuItemBuilder::with_id("quit", "Quit Lathe").build(app)?)
        .build()
}

/// Show the current profiles in the tray menu. Does nothing without a tray icon.
pub fn refresh_tray_menu(app: &AppHandle) {
    let Some(tray) = app.tray_by_id("guard") else {
        return;
    };
    if let Err(e) = tray_menu(app).and_then(|m| tray.set_menu(Some(m))) {
        eprintln!("tray menu: {e}");
    }
}

/// Tell the window and the tray that settings or tweaks changed without them.
fn changed(app: &AppHandle) {
    refresh_tray_menu(app);
    let _ = app.emit("changed", ());
}

/// Creates the tray icon once; later calls do nothing.
pub fn ensure_tray(app: &AppHandle) {
    if app.tray_by_id("guard").is_some() {
        return;
    }
    let build = || -> tauri::Result<()> {
        let menu = tray_menu(app)?;
        let mut b = TrayIconBuilder::with_id("guard")
            .tooltip("Lathe")
            .menu(&menu)
            .show_menu_on_left_click(false)
            .on_menu_event(|app, e| match e.id().as_ref() {
                "open" => show_main(app),
                "check" => {
                    let h = app.clone();
                    tauri::async_runtime::spawn(async move {
                        guard_tick(&h, commands::GuardRun::Tray).await
                    });
                }
                "quit" => app.exit(0),
                id => {
                    if let Some(id) = id.strip_prefix("profile:").map(String::from) {
                        let h = app.clone();
                        tauri::async_runtime::spawn(async move {
                            commands::profile_switch(&h.state::<commands::App>(), id).await;
                            changed(&h);
                        });
                    }
                }
            })
            .on_tray_icon_event(|tray, e| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = e
                {
                    show_main(tray.app_handle());
                }
            });
        if let Some(icon) = app.default_window_icon() {
            b = b.icon(icon.clone());
        }
        b.build(app)?;
        Ok(())
    };
    if let Err(e) = build() {
        eprintln!("tray: {e}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let ops: Arc<dyn sys::SystemOps> = Arc::new(sys::win::WinOps::new());
    let (dir, portable) = store::locate();
    let store = Arc::new(store::Store::open(dir, portable));

    let args: Vec<String> = std::env::args().collect();
    if let Some(code) = cli::run(&args, ops.as_ref(), &store) {
        std::process::exit(code);
    }

    if tauri::webview_version().is_err() {
        webview_missing();
        std::process::exit(1);
    }

    let hardware = hardware::detect(ops.as_ref());
    let platform = hardware::platform(&hardware);
    let state = commands::App {
        ops,
        catalog: Arc::new(engine::load_catalog()),
        store,
        platform,
        hardware,
        monitor: Mutex::new(None),
        admin: is_admin(),
        busy: tokio::sync::Mutex::new(()),
    };

    let tray_flag = args.iter().any(|a| a == "--tray");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(state)
        .setup(move |app| {
            let handle = app.handle();
            // Created hidden, so starting in the tray never flashes the window.
            if !tray_flag {
                show_main(handle);
            }
            if background(handle) || tray_flag {
                ensure_tray(handle);
            }
            // Setup runs once, so the loop starts once; it re-checks `guard_enabled` each tick.
            {
                let h = handle.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(120)).await;
                    loop {
                        // Before Guard, which may put some of the changes back.
                        if background(&h) {
                            let _ = commands::observe(&h.state::<commands::App>()).await;
                        }
                        // Guard may have been turned off since the last tick.
                        if guard_enabled(&h) {
                            guard_tick(&h, commands::GuardRun::Timer).await;
                        }
                        tokio::time::sleep(Duration::from_secs(6 * 3600)).await;
                    }
                });
            }
            // The first look also undoes a session that a crash cut short.
            {
                let h = handle.clone();
                tauri::async_runtime::spawn(async move {
                    let mut misses = 0;
                    loop {
                        let (switched, m) =
                            commands::games_tick(&h.state::<commands::App>(), misses).await;
                        misses = m;
                        if switched {
                            changed(&h);
                        }
                        tokio::time::sleep(Duration::from_secs(5)).await;
                    }
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" && background(window.app_handle()) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::list_tweaks,
            commands::tweak_states,
            commands::plan_tweaks,
            commands::apply_tweaks,
            commands::list_apps,
            commands::apps_installed,
            commands::apps_updates,
            commands::siege_read,
            commands::siege_apply,
            commands::siege_undo,
            commands::siege_launch,
            commands::apps_run,
            commands::revert_tweaks,
            commands::change_log,
            commands::create_restore_point,
            commands::restart_explorer,
            commands::get_settings,
            commands::set_settings,
            commands::unlock_danger,
            commands::activity_log,
            commands::network_log,
            commands::monitor_sample,
            commands::cleanup_scan,
            commands::cleanup_files,
            commands::cleanup_run,
            commands::startup_list,
            commands::startup_tasks,
            commands::startup_set,
            commands::bench_run,
            commands::bench_list,
            commands::bench_delete,
            commands::schedule_set,
            commands::guard_check,
            commands::guard_set,
            commands::games_sync,
            commands::set_backdrop,
            commands::read_text_file,
            commands::write_text_file,
            commands::gallery_fetch,
            commands::update_check,
            commands::update_install,
        ])
        .build(tauri::generate_context!())
        .expect("error while running Lathe")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                let app = app.state::<commands::App>();
                // While a batch runs, the next start puts the game's changes back.
                let free = app.busy.try_lock();
                if free.is_ok() {
                    games::end(app.ops.as_ref(), &app.catalog, &app.store);
                }
            }
        });
}

/// Guided screen for machines without the Edge WebView2 Runtime: explain, then offer the official download page.
fn webview_missing() {
    use windows::core::HSTRING;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, IDYES, MB_ICONINFORMATION, MB_YESNO, SW_SHOWNORMAL,
    };
    const URL: &str = "https://developer.microsoft.com/microsoft-edge/webview2/";
    let text = format!(
        "Lathe needs the Microsoft Edge WebView2 Runtime to draw its window. It is either not installed on this PC or damaged (Windows may still list it as installed after its files were removed).\n\n\
         1. Choose Yes to open the download page.\n\
         2. Download the \"Evergreen Standalone Installer\" (x64) and run it as administrator.\n\
         3. Start Lathe again.\n\n\
         The installer version of Lathe installs the runtime automatically.\n\n{URL}"
    );
    unsafe {
        let r = MessageBoxW(
            None,
            &HSTRING::from(text),
            &HSTRING::from("Lathe: WebView2 Runtime required"),
            MB_YESNO | MB_ICONINFORMATION,
        );
        if r == IDYES {
            ShellExecuteW(
                None,
                &HSTRING::from("open"),
                &HSTRING::from(URL),
                None,
                None,
                SW_SHOWNORMAL,
            );
        }
    }
}
