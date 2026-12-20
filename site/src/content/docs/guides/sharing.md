---
title: "Sharing presets and themes"
description: "Preset files, theme files and share codes."
---

- **Preset files** (`.preset.json`) list tweak IDs only. They never contain commands or scripts.
- **Theme files** (`.theme.json`) are validated against the schema before use.
- **Share codes** start with `LATHE-P1:` (preset) or `LATHE-T1:` (theme). They are compressed JSON in base64url.
- Every import shows a preview and asks for confirmation. Lathe removes Danger Zone tweaks from imported presets; you can add them yourself after you unlock the Danger Zone.
- The community gallery is off by default. When you turn it on, Lathe reads a static index from `raw.githubusercontent.com` and logs each request.
