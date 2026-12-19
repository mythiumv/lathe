//! Lathe: reversible Windows tweaking, debloating and optimization.

pub mod bench;
pub mod cleanup;
pub mod cli;
pub mod commands;
pub mod engine;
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
            commands::startup_set,
            commands::bench_run,
            commands::bench_list,
            commands::bench_delete,
            commands::schedule_set,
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
