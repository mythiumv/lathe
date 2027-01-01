//! Lathe: reversible Windows tweaking, debloating and optimization.

pub mod apps;
pub mod bench;
pub mod cleanup;
pub mod cli;
pub mod commands;
pub mod engine;
pub mod games;
pub mod guard;
pub mod hardware;
pub mod monitor;
pub mod net;
pub mod profiles;
pub mod startup;
pub mod store;
pub mod sys;

use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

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

/// Creates the Guard tray icon once; later calls do nothing.
pub fn ensure_tray(app: &AppHandle) {
    if app.tray_by_id("guard").is_some() {
        return;
    }
    let build = || -> tauri::Result<()> {
        let menu = MenuBuilder::new(app)
            .item(&MenuItemBuilder::with_id("open", "Open Lathe").build(app)?)
            .item(&MenuItemBuilder::with_id("check", "Check now").build(app)?)
            .item(&MenuItemBuilder::with_id("quit", "Quit Lathe").build(app)?)
            .build()?;
        let mut b = TrayIconBuilder::with_id("guard")
            .tooltip("Lathe Guard")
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
                _ => {}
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
            let enabled = guard_enabled(handle);
            // Created hidden, so starting in the tray never flashes the window.
            if !tray_flag {
                show_main(handle);
            }
            if enabled || tray_flag {
                ensure_tray(handle);
            }
            // Setup runs once, so the loop starts once; it re-checks `guard_enabled` each tick.
            {
                let h = handle.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(120)).await;
                    loop {
                        // Guard may have been turned off since the last tick.
                        if guard_enabled(&h) {
                            guard_tick(&h, commands::GuardRun::Timer).await;
                        }
                        tokio::time::sleep(Duration::from_secs(6 * 3600)).await;
                    }
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" && guard_enabled(window.app_handle()) {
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
            commands::set_backdrop,
            commands::read_text_file,
            commands::write_text_file,
            commands::gallery_fetch,
            commands::update_check,
            commands::update_install,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lathe");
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
