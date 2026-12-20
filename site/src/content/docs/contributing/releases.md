---
title: "Releases and updates"
description: "Updater signing, the release workflow and local release builds."
---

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
