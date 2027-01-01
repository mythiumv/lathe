# Known limitations

This file lists what Lathe does not do, does only partly, or leaves out on purpose. It is part of the quality gate: when a tweak cannot be verified, it goes here instead of into the catalog.

## Behaviour of the app

- **Per-user settings apply to the elevated account.** Lathe runs as administrator. HKCU tweaks change the hive of the account that approved the elevation prompt. If a standard user elevates with an administrator's credentials, the administrator's settings change, not the standard user's.
- **Store app removal is per user.** Debloat removes apps for the current user. Revert reinstalls from the package files that remain in `WindowsApps`. If Windows has removed those files (for example after a feature update or `DISM` cleanup), revert reports a failure and the app must be reinstalled from the Microsoft Store.
- **Some policies only work on Pro, Enterprise or Education.** Group Policy values written to the registry are ignored by Home for several settings, mainly Windows Update deferral and some telemetry levels. Their descriptions say so, but Lathe cannot detect the effective policy result.
- **Overlapping tweaks.** A few tweaks touch related settings (for example "Visual effects: best performance" and "Turn off animations"). Reverting one does not revert the other.
- **Windows can undo tweaks.** Feature updates sometimes reset settings, re-enable services or reinstall apps. The state column always shows the live value, so a reset shows as "Not applied".
- **Guard only checks tweaks Lathe applied and recorded.** Settings you changed by other means are not re-applied; after a Windows update, Home lists them.
- **The list after a Windows update covers only Lathe's tweaks.** It compares on and off, so a tweak that was partly applied is left out. Settings you changed by hand between Lathe's last check and the update are listed too.
- **Game profiles switch only part of a profile.** Tweaks that need a restart, a sign-out or an Explorer restart are not switched with a game, and neither are Danger Zone, Debloat, Cleanup, Security and Startup tweaks or PowerShell commands other than power plans.
- **Some game settings are read at launch.** Lathe notices a game up to 5 seconds after it starts. If the game reads a setting before that, the change has no effect until the tweak is kept on all the time.
- **Games are found by file name.** Two games with the same `.exe` name cannot be told apart.
- **winget runs elevated.** Lathe runs elevated, so winget runs elevated too. A few installers that install per user (for example Spotify) refuse to run elevated; those apps fail with winget's exit code.
- **App updates are read from the table `winget upgrade` prints.** It has no other output, so the list can come up empty if a winget version changes that table. Updating still works.
- **Boot settings detection** (boot menu timeout, legacy boot menu, and DEP in the Danger Zone) reads `bcdedit` output. It matches only setting names, numbers and values such as `Legacy` and `AlwaysOff`, which bcdedit does not translate, but it is tested on English systems only. The boot logo tweak checks only that its value exists, because bcdedit translates Yes and No. Apply and revert work in every language.
- **Taskbar Widgets button (`TaskbarDa`).** Windows 11 protects this value with the User Choice Protection Driver on recent builds. Lathe uses the supported Widgets policy instead of writing the protected value.

## Monitor and benchmark

- **Game settings supports only Rainbow Six Siege.** You start its benchmark yourself in the game's options; Lathe does not press keys in a game with anti-cheat. The FPS numbers are the ones Siege reports, without 1% lows. Graphics settings are only ever suggested at their lowest step, because the file does not say what the steps in between mean.
- **AMD driver tweaks are experimental.** They use AMD's ADLX library and were checked against its published header, not on an AMD card. Smart Optimize does not select them. On a PC with two AMD graphics chips they apply to the discrete one.
- **Driver tweaks change the global settings.** A setting chosen for one game in the NVIDIA or AMD software wins over them, and a running game picks them up after a restart. Game profiles do not switch them.
- **AMD and Intel GPUs.** Usage and memory come from the Windows performance counters, temperature shows N/A. This was checked on an NVIDIA card only, not on AMD or Intel hardware. With several cards, Monitor shows the one with the most memory of its own.
- **CPU temperature.** Lathe does not install a kernel driver. The "ACPI zone" value comes from `MSAcpi_ThermalZoneTemperature`, which many boards do not expose and which is not the CPU package temperature.
- **Disk activity** is the sum of per-process I/O and includes cached reads.
- **Startup impact** is an estimate based on the size of the executable, not a measurement.
- **Benchmark variance.** Boot time comes from the Diagnostics-Performance event log and needs a full restart (not Fast Startup resume) between runs. Idle numbers vary run to run; compare several runs before drawing conclusions.

## Cleanup

- Files in use are skipped and counted.
- Browser caches are cleaned only for Edge, Chrome and Firefox default locations.
- Component store cleanup (`DISM /StartComponentCleanup /ResetBase`) is left out: it cannot be reverted and removes the ability to uninstall updates.

## Left out of the catalog on purpose

These are common in other tools but are not included, because the effect is unproven, depends on hardware in ways Lathe cannot verify, or causes harm on modern Windows:

| Item | Reason |
| --- | --- |
| Disabling Prefetch/SysMain on SSDs | Windows already tunes this for SSDs; disabling slows app launch. (SysMain is available as an Advanced service toggle.) |
| Nagle's algorithm (`TcpAckFrequency`, `TCPNoDelay`) | Per-interface, only affects specific legacy games, no measurable effect for most traffic. |
| HPET / `useplatformclock` / `disabledynamictick` | Results depend on platform; can worsen timer resolution and input latency. |
| `Win32PrioritySeparation` values | Folklore values with no documented, reproducible benefit. |
| "Reserved" QoS bandwidth (`NonBestEffortLimit`) | Windows does not reserve 20% bandwidth; the setting only affects QoS-tagged traffic. |
| Disabling IPv6 | Microsoft documents that this breaks Windows components; not supported. |
| Core parking registry edits | Handled by the power plan and the scheduler; hybrid CPUs depend on it. |
| `SvcHostSplitThresholdInKB` | Memory saving is negligible; reduces service isolation. |
| `LargeSystemCache`, `IoPageLockLimit` | No effect on current Windows versions. |
| Gaming "Do not disturb while gaming" | The registry value for this was not verifiable across builds. |
| Most vendor GPU settings (NVIDIA Control Panel, AMD Software) | Only ten documented driver settings are included, through the vendors' own libraries. |

## Platform

- Windows 10 builds before 1809 (17763) are not supported.
- ARM64 builds are not produced yet.
- The app is not Authenticode-signed yet, so SmartScreen warns on first run.
- The interface is English only.
