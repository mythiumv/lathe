---
title: "Install"
description: "System requirements, the installer and portable mode."
---

Download the installer or the portable exe from the [latest release](https://github.com/mythiumv/lathe/releases/latest). Both are for Windows 10 and 11 on x64.

## Requirements

- Windows 10 1809 or later, or Windows 11
- Microsoft Edge WebView2 Runtime (the installer downloads it if missing)
- Administrator rights (the app asks for elevation on launch)

## Portable mode

Lathe runs portable when a file named `portable` sits next to the exe, or when the exe name contains "portable". Data then lives in a `LatheData` folder next to the exe instead of `%APPDATA%\Lathe`. The portable build does not install updates itself; it shows a download link instead.

## Updates

Settings offers automatic updates (check at launch and prompt), manual checks, or none. Updates are signed, and the Network activity page lists every request.
