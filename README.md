<p align="center">
  <img src="docs/assets/banner.png" alt="Lathe: tune Windows 10 and 11, undo every change. Reversible, no telemetry, restore points, 73 themes." width="100%">
</p>

<p align="center">
  <a href="https://github.com/mythiumv/lathe/releases/latest"><b>Download</b></a> ·
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#building-from-source">Build from source</a> ·
  <a href="#adding-a-tweak">Add a tweak</a>
</p>

Lathe is a Windows 10 and 11 tuning tool. It changes privacy, performance, interface and service settings, and it can undo every change it makes.

**[Download the latest release](https://github.com/mythiumv/lathe/releases/latest)**: installer or portable exe, Windows 10 and 11, x64.

<p align="center">
  <img src="docs/screenshots/home.png" alt="Lathe home screen: a dial of concentric rings, one per tweak category, showing how many tweaks are applied" width="100%">
</p>

| | |
| --- | --- |
| **Reversible** | Before a change, Lathe records the previous value of every registry value, service, scheduled task and app it touches. Revert restores those values exactly. |
| **Honest** | Each tweak shows what it does in plain English, the exact keys, services or commands it changes, a risk level, which Windows builds it supports, and whether it needs a restart. |
| **Private** | No telemetry and no analytics. Only two features use the network: the updater and the optional community gallery. Both have a switch in Settings, and the Network activity page lists every request Lathe has made. |
| **Safe defaults** | Lathe offers a System Restore point on first launch and before each batch. Dangerous tweaks sit in a locked Danger Zone that presets, imports, Smart Optimize and "Apply recommended" never touch. |

## Screenshots

| | |
| --- | --- |
| ![A tweak expanded to show what it changes, its compatibility and how it was verified](docs/screenshots/category.png) | ![Smart Optimize review step: proposed changes grouped by category, each with its exact registry value, and a bar that says a restart is needed](docs/screenshots/wizard.png) |
| **Every tweak shows its work.** What it changes, where it runs, and how it was verified. | **Smart Optimize** proposes changes for your goal, grouped by category. You review each one and see which restart they need. |
| ![The locked Danger Zone with its two-step unlock](docs/screenshots/danger.png) | ![Cleanup scan results sorted by size, with unsafe areas marked Review first](docs/screenshots/cleanup.png) |
| **The Danger Zone** stays locked behind a hold and a typed phrase. | **Cleanup** shows every area and file before it deletes anything. |
| ![Live monitor with processor, memory, graphics, disk, network and per-core charts](docs/screenshots/monitor.png) | ![The Themes page with theme cards grouped by layout](docs/screenshots/themes.png) |
| **Live monitor** for CPU, memory, GPU, disk and network. | **73 themes**, including Material 1, 2 and 3, and a live editor. Themes can also change the layout: floating sidebar, icon rail, top tabs, bottom dock, flat pages or a tile home screen. |

<p align="center">
  <img src="docs/screenshots/home-fluid.png" alt="Home screen in the light Fluid theme" width="100%">
  <br><sub>The light Fluid theme. Screenshots use sample data from the browser preview (<code>npm run dev</code>).</sub>
</p>

## Features

| Area | What it does |
| --- | --- |
| Tweak catalog | 315 tweaks in 15 categories plus the Danger Zone, each checked against the Windows build and hardware |
| Apply modes | Instant (each switch applies at once) or Queue (review a diff, then apply in one batch); dry run in both |
| Smart Optimize | Detects hardware, asks for a goal (balanced, gaming, work, privacy), groups the picks by category with search, says which restart they need, creates a restore point |
| Cleanup | 14 scan areas with file lists and sizes; only files older than the stated age are removed |
| Startup | Enable or disable Run keys, startup folders and logon tasks the way Task Manager does |
| Monitor | CPU, per-core load, RAM, GPU (NVIDIA through NVML), disk, network, temperatures; stops polling when hidden |
| Undo history | Every batch is listed in Activity; roll back to before any of them in one step |
| Profiles | Save the applied tweaks as named sets such as Gaming or Work, and switch between them |
| Health check | Home flags tweaks that Lathe applied but something (usually Windows Update) reset, and applies them again |
| Benchmark | Boot time, idle RAM, processes, services, background CPU, disk latency, startup items, with comparisons |
| Maintenance | `lathe.exe --maintenance` and `--apply-preset <file>`, plus a scheduled task you can turn on in Settings |
| Themes | 73 built-in themes in six layout styles, including Material 1, 2 and 3 in light and dark, a live editor, import and export, share codes |
| Languages | English, German, Spanish and French; add a language by copying one JSON file |
| Sharing | `.preset.json`, `.theme.json` and compact share codes; presets hold tweak IDs only |

## Requirements

- Windows 10 1809 or later, or Windows 11
- Microsoft Edge WebView2 Runtime (the installer downloads it if missing)
- Administrator rights (the app asks for elevation on launch)

## Building from source

Build on Windows, not in WSL. You need:

- Rust stable (MSVC toolchain): `winget install Rustlang.Rustup`
- Visual Studio Build Tools with the "Desktop development with C++" workload
- Node.js 20 or later

```powershell
npm ci
npm run tauri dev       # development window with hot reload
npm run tauri build     # NSIS installer in src-tauri/target/release/bundle/nsis
```

The release build of `src-tauri/target/release/lathe.exe` is also the portable app. See [Portable mode](#portable-mode).

### Checks

```powershell
npm run typecheck
npm test
cd src-tauri
$env:LATHE_NO_ELEVATE = "1"   # test binaries must not request elevation
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

`cargo test -- --ignored audit_live` runs a read-only audit of the whole catalog against the current machine. It changes nothing and prints the tweaks whose targets are missing.

To develop the UI without Windows, run `npm run dev` and open http://localhost:1420. A mock backend in `src/lib/mock.ts` stands in for the Rust commands.

## Adding a tweak

Tweaks are data. You do not need to touch UI code.

1. Open the category file in `catalog/src/`, for example `catalog/src/privacy.mjs`.
2. Add an entry with the `t()` helper:

   ```js
   t("privacy.example", "Turn off example tracking",
     "Stops Windows from sending example data. Nothing else changes.",
     { risk: "safe", tags: ["telemetry"], goals: ["privacy"], reboot: "none", os: { minBuild: 17763 } },
     [dword(`${POL}\\Example`, "Disabled", 1)])
   ```

   Action helpers: `dword`, `sz`, `del` (registry), `svc` (service start type), `task` (scheduled task), `appx` (Store app), `cmd` (PowerShell with detect, apply and revert), `powercfg` and `powerPlan`.
3. Run `npm run catalog`. This validates the catalog and writes `src-tauri/catalog/catalog.json` and `src/locales/en/tweaks.json`.
4. Run `cargo test` in `src-tauri`. The catalog test checks IDs, risk rules and the minimum count.

Rules for the catalog:

- Only add a tweak you can verify against Microsoft documentation or a reproducible test. If you are unsure, leave it out and add it to KNOWN_LIMITATIONS.md.
- Never invent vendor registry keys. Mark anything that only works through a vendor tool with `vendorTool`.
- Dangerous tweaks need a `warn` text that states the real consequence. They are never recommended.

## Adding a theme

1. Copy any file from `src/themes/builtin/` and change `id`, `name` and the tokens.
2. Run `npm test`. The test checks the schema and text contrast (body text at least 7:1, secondary at least 4.6:1).

Themes are plain JSON. They cannot contain CSS, scripts or remote URLs. Images must be PNG, JPEG or WebP data URIs under 200 KB. You can also build a theme in the app: open Themes, choose Duplicate on any theme, edit it live, then Save.

Built-in palettes come from `scripts/gen-themes.mjs`. Run `node scripts/gen-themes.mjs` after you change it.

## Adding a language

1. Create `src/locales/<code>/`, for example `src/locales/it/`, using a standard language code.
2. Copy `ui.json` (and optionally `tweaks.json`) from `src/locales/en/` and translate the values. Keep the keys and the `{{placeholders}}`. Set `language.name` to the language's own name.
3. Rebuild. The language appears in the picker automatically.

Missing keys fall back to English, so a partial translation works. Right-to-left languages (Arabic, Hebrew, Persian, Urdu) switch the layout direction automatically from the language code. `src/locales/de/`, `es/` and `fr/` are complete interface translations you can use as examples; `src/locales/locales.test.ts` checks that every key and placeholder is present.

## Sharing presets and themes

- **Preset files** (`.preset.json`) list tweak IDs only. They never contain commands or scripts.
- **Theme files** (`.theme.json`) are validated against the schema before use.
- **Share codes** start with `LATHE-P1:` (preset) or `LATHE-T1:` (theme). They are compressed JSON in base64url.
- Every import shows a preview and asks for confirmation. Lathe removes Danger Zone tweaks from imported presets; you can add them yourself after you unlock the Danger Zone.
- The community gallery is off by default. When you turn it on, Lathe reads a static index from `raw.githubusercontent.com` and logs each request.

## Portable mode

Lathe runs portable when a file named `portable` sits next to the exe, or when the exe name contains "portable". Data then lives in a `LatheData` folder next to the exe instead of `%APPDATA%\Lathe`. The portable build does not install updates itself; it shows a download link instead.

## Releases and updates

The updater checks GitHub Releases for a signed `latest.json`. Settings offers automatic (check on launch and prompt), manual, or off.

To set up signing once:

1. Generate a key pair: `npx tauri signer generate -w lathe-updater.key`
2. Put the public key in `src-tauri/tauri.conf.json` under `plugins.updater.pubkey`.
3. Add two GitHub Actions secrets: `TAURI_SIGNING_PRIVATE_KEY` (the content of the private key file) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
4. Never commit the private key. `.gitignore` excludes `*.key`.

Push a tag such as `v0.2.0`. The release workflow builds the installer and the portable exe, signs the update artifacts and publishes a draft release with `latest.json`. If the `TAURI_SIGNING_PRIVATE_KEY` secret is not set, the workflow skips instead, and you build the release locally:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw path\to\lathe-updater.key
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
npx tauri build
node scripts/latest-json.mjs "Release notes"
Copy-Item src-tauri/target/release/lathe.exe Lathe-0.2.0-portable.exe
gh release create v0.2.0 src-tauri/target/release/bundle/nsis/Lathe_0.2.0_x64-setup.exe src-tauri/target/release/bundle/nsis/Lathe_0.2.0_x64-setup.exe.sig src-tauri/target/release/bundle/nsis/latest.json Lathe-0.2.0-portable.exe
```

After publishing, `node scripts/verify-update.mjs` downloads `latest.json` and the installer the way the updater does, and checks the signature against the public key in `tauri.conf.json`.

Authenticode code signing is not set up yet. Until it is, Windows SmartScreen will warn on first run. A future step is to add a certificate (for example through Azure Trusted Signing) and set `bundle.windows.signCommand`.

## Project layout

```
catalog/            tweak definitions (source of truth) and the build script
scripts/            theme generator, release helpers, README art (scripts/readme)
src/                React UI: pages, components, theme engine, i18n, mock backend
src-tauri/src/      Rust: engine, system layer (real and mock), store, CLI, monitor, cleanup
.github/workflows/  CI and release
```

See [PLAN.md](PLAN.md) for the architecture.

## License

MIT. See [LICENSE](LICENSE).
