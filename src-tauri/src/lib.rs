//! Lathe: reversible Windows tweaking, debloating and optimization.

pub mod bench;
pub mod cleanup;
pub mod cli;
pub mod commands;
pub mod engine;
pub mod guard;
pub mod hardware;
pub mod monitor;
pub mod net;
pub mod startup;
pub mod store;
pub mod sys;

use std::sync::{Arc, Mutex};

fn is_admin() -> bool {
    unsafe { windows::Win32::UI::Shell::IsUserAnAdmin().as_bool() }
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

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::list_tweaks,
            commands::tweak_states,
            commands::plan_tweaks,
            commands::apply_tweaks,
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
