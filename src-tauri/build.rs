fn main() {
    // Test binaries share the build script output; set LATHE_NO_ELEVATE=1 for
    // `cargo test` so they run without a UAC prompt. Release builds always elevate.
    println!("cargo:rerun-if-env-changed=LATHE_NO_ELEVATE");
    println!("cargo:rerun-if-changed=app.manifest");
    let mut attrs = tauri_build::Attributes::new();
    if std::env::var_os("LATHE_NO_ELEVATE").is_none() {
        let windows =
            tauri_build::WindowsAttributes::new().app_manifest(include_str!("app.manifest"));
        attrs = attrs.windows_attributes(windows);
    }
    tauri_build::try_build(attrs).expect("failed to run tauri build script");
}
