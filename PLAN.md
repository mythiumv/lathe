# Lathe — Build Plan

Lathe is a Windows 10/11 tweaking, debloating and optimization app. It is
reversible by design, honest about what every change does, and private
(no telemetry).

## Architecture

```
┌──────────────────────── WebView2 (React + TS + Vite) ────────────────────────┐
│  Theme engine (CSS variables from JSON tokens) · Motion profiles (motion)    │
│  i18next (locales/*.json)  · Pages: Home, Categories, Danger Zone, Wizard,   │
│  Cleanup, Startup, Monitor, Benchmark, Themes, Settings, Activity, Network   │
└──────────────── invoke() / Channel<T> (streamed progress) ───────────────────┘
┌──────────────────────────── Rust (Tauri v2) ─────────────────────────────────┐
│ commands.rs   thin async command layer (spawn_blocking for system work)     │
│ engine/       catalog loader, detect / apply / revert, batch, dry run       │
│ sys/          SystemOps trait  ── WinOps (winreg, sc, schtasks, PowerShell) │
│                               └─ MockOps (in-memory, used by unit tests)    │
│ store.rs      change log (previous values), activity log, settings, data dir│
│ hardware.rs   CPU / GPU / RAM / disk / chassis via WMI + NVML               │
│ monitor.rs    live samples (sysinfo + NVML + WMI thermal zone)              │
│ cleanup.rs    scan + delete with exact file lists                           │
│ startup.rs    run keys, startup folders, tasks                              │
│ bench.rs      snapshot benchmark                                            │
│ net.rs        the only HTTP client; logs every request                      │
│ cli.rs        --maintenance, --apply-preset, scheduler registration         │
└──────────────────────────────────────────────────────────────────────────────┘
```

## Folder structure

```
catalog/            tweak authoring sources (*.mjs) + build script
src-tauri/catalog/  generated tweak definitions (JSON, embedded in binary)
src-tauri/src/      Rust backend
src/                React frontend
  locales/<lang>/   ui.json, tweaks.json
  themes/builtin/   *.theme.json
  theme/            token schema, validation, apply, motion profiles
  pages/ components/ lib/
```

## Tweak schema (generated JSON)

```jsonc
{
  "id": "privacy.advertising_id",
  "category": "privacy",
  "risk": "safe",                 // safe | moderate | advanced | dangerous
  "os": { "win10": true, "win11": true, "minBuild": 10240, "maxBuild": null },
  "hw": { "cpu": "intel", "gpu": null, "chassis": "laptop" }, // optional
  "reboot": "none",               // none | signout | reboot
  "tags": ["ads"],
  "verified": "Documented policy AdvertisingInfo/DisabledByGroupPolicy",
  "recommended": true,            // eligible for "Apply recommended" (safe only)
  "actions": [
    { "type": "reg", "path": "HKLM\\SOFTWARE\\...", "name": "X", "kind": "dword", "value": 1 },
    { "type": "service", "name": "DiagTrack", "start": "disabled" },
    { "type": "task", "path": "\\Microsoft\\Windows\\...", "enabled": false },
    { "type": "appx", "package": "Microsoft.BingNews" },
    { "type": "cmd", "apply": "powercfg ...", "revert": "powercfg ...", "detect": "..." }
  ]
}
```

Name and description come from `tweak.<id>.name` / `tweak.<id>.desc` in the
locale files. `reg`, `service` and `task` actions are reverted automatically
from the recorded previous state. `cmd` actions carry explicit revert
commands. Presets can only reference tweak IDs.

## Theme schema

`*.theme.json`: `id, name, mode, tokens{ color.*, radius.*, space.density,
font.family, font.scale, blur, transparency, shadow, icon.style,
layout.sidebar, layout.sidebarWidth }, motion{ stiffness, damping, mass,
durationScale, stagger, transition, reducedMotion }`. Validated in
`src/theme/schema.ts`; contrast checked by a unit test for every theme.

## Timeline

1. Scaffold, shell, theme engine (6 themes), motion system, settings, i18n.
2. Tweak engine, mock layer, restore points, activity log, apply modes, 80 tweaks.
3. Catalog to 200+, Cleanup, Startup, hardware detection, Smart Optimize.
4. Monitor, benchmark, CLI mode, scheduler.
5. Remaining themes, Fluid flagship theme, theme editor, sharing.
6. Updater, installers, CI, docs, polish.

Each phase ends with cargo check, clippy, tsc, tests, build, commit.
