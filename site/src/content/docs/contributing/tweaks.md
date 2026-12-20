---
title: "Add a tweak"
description: "Tweaks are data: add one to the catalog without touching UI code."
---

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

- Only add a tweak you can verify against Microsoft documentation or a reproducible test. If you are unsure, leave it out and add it to [KNOWN_LIMITATIONS.md](https://github.com/mythiumv/lathe/blob/main/KNOWN_LIMITATIONS.md).
- Never invent vendor registry keys. Mark anything that only works through a vendor tool with `vendorTool`.
- Dangerous tweaks need a `warn` text that states the real consequence. They are never recommended.
