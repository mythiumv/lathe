<p align="center">
  <img src="docs/assets/banner.png" alt="Lathe: shape Windows to fit, undo any of it. Reversible, no telemetry, restore points, 73 themes." width="100%">
</p>

<p align="center">
  <a href="https://github.com/mythiumv/lathe/releases/latest"><b>Download</b></a> ·
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="https://mythiumv.github.io/lathe/"><b>Docs</b></a> ·
  <a href="https://mythiumv.github.io/lathe/contributing/tweaks/">Add a tweak</a>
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
| ![Live monitor with processor, memory, graphics, disk, network and per-core charts](docs/screenshots/monitor.png) | ![The Themes page shown in the Material 3 Dark theme, with the six Material theme cards](docs/screenshots/themes.png) |
| **Live monitor** for CPU, memory, GPU, disk and network. | **73 themes**, including Material 1, 2 and 3, and a live editor. Themes can also change the layout: floating sidebar, icon rail, top tabs, bottom dock, flat pages or a tile home screen. |

<p align="center">
  <img src="docs/screenshots/home-fluid.png" alt="Home screen in the light Fluid theme" width="100%">
  <br><sub>The light Fluid theme. Screenshots use sample data from the browser preview (<code>npm run dev</code>).</sub>
</p>

## Features

| Area | What it does |
| --- | --- |
| Tweak catalog | 325 tweaks in 15 categories plus the Danger Zone, each checked against the Windows build and hardware |
| Apply modes | Instant (each switch applies at once) or Queue (review a diff, then apply in one batch); dry run in both |
| Smart Optimize | Detects hardware, asks for a goal (balanced, gaming, competitive, streaming, work, privacy, battery life on laptops, ultra performance), groups the picks by category with search, says which restart they need, creates a restore point; Default undoes only what Ultra Performance changed |
| Cleanup | 14 scan areas with file lists and sizes; only files older than the stated age are removed |
| Startup | Enable or disable Run keys, startup folders and logon tasks the way Task Manager does |
| Monitor | CPU, per-core load, RAM, GPU (NVIDIA through NVML, AMD and Intel through the Windows counters), disk, network, temperatures; stops polling when hidden |
| Undo history | Every batch is listed in Activity; roll back to before any of them in one step |
| Profiles | Save the applied tweaks as named sets such as Gaming or Work, and switch between them in Settings or from the tray |
| Game profiles | Link a profile to a game: Lathe turns it on while the game runs and puts back what it changed when the game closes |
| Health check | Home flags tweaks that Lathe applied but something (usually Windows Update) reset, and applies them again |
| Windows updates | After Windows installs an update, Home lists every tweak setting that is different from before, also those Lathe never touched, and can put them back |
| Lathe Guard | A tray process that starts at sign-in, re-checks your changes every 6 hours and re-applies what Windows reset (or asks first); Danger Zone tweaks are never re-applied automatically |
| Apps | 36 curated apps in six categories, installed, updated or uninstalled in one batch with winget, with available updates listed; profiles can include them |
| Game settings | Rainbow Six Siege: suggests settings for your PC and goal, changes them with undo, and compares the results of the in-game benchmark |
| Benchmark | Boot time, idle RAM, processes, services, background CPU, disk latency, startup items, with comparisons |
| Command line | `lathe.exe --status`, `--profile <name>`, `--revert <id>` or `--revert --all`, `--apply-preset <file>` and `--maintenance`, plus a scheduled maintenance task you can turn on in Settings |
| Themes | 73 built-in themes in six layout styles, including Material 1, 2 and 3 in light and dark, a live editor, import and export, share codes |
| Sharing | `.preset.json`, `.theme.json` and compact share codes; presets hold tweak IDs only |

## Requirements

- Windows 10 1809 or later, or Windows 11
- Microsoft Edge WebView2 Runtime (the installer downloads it if missing)
- Administrator rights (the app asks for elevation on launch)

## Documentation

The full guide lives at **[mythiumv.github.io/lathe](https://mythiumv.github.io/lathe/)**:

- [Install and portable mode](https://mythiumv.github.io/lathe/guides/install/)
- [Sharing presets and themes](https://mythiumv.github.io/lathe/guides/sharing/)
- [Build from source](https://mythiumv.github.io/lathe/contributing/building/)
- [Add a tweak](https://mythiumv.github.io/lathe/contributing/tweaks/) or [a theme](https://mythiumv.github.io/lathe/contributing/themes/)
- [Releases and updates](https://mythiumv.github.io/lathe/contributing/releases/)

## License

MIT. See [LICENSE](LICENSE).
