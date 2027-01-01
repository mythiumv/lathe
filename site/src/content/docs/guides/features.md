---
title: "Features"
description: "What each part of Lathe does."
---

<!-- Generated from README.md by scripts/sync-readme.mjs. Edit the README instead. -->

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
