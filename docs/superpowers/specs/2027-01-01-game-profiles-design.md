# Lathe 0.3: game profiles, command line, new goals

Approved in conversation on 2027-01-01. First of four releases: 0.4 (what Windows Update changed, app update list, AMD and Intel GPU usage), 0.5 (AMD and NVIDIA driver settings), 0.6 (game settings and benchmarks, Siege first).

## Why

Profiles exist, but switching is by hand in Settings. People want their gaming tweaks while a game runs and their normal setup the rest of the time.

## Game profiles

- A profile can be linked to one or more games, by `.exe` file name. A game belongs to one profile.
- Lathe looks at the names of running programs every 5 seconds, only while a game is linked. It uses a process snapshot and never opens the game's process, because of anti-cheat.
- When a linked game starts, Lathe applies the profile's tweaks that are not on yet. When it has been gone for two checks, Lathe reverts exactly those, and turns a replaced power plan back on.
- Only tweaks that take effect at once are switched: no restart, sign-out or Explorer restart needed, not in the Danger Zone, and not in Debloat, Cleanup, Security or Startup. Commands are left out too, except power plans. The profile row says how many that is.
- Tweaks Lathe already applied before the game are never touched, also when Windows reset them; that is Guard's job.
- The session is saved before the first change. After a crash, Lathe puts things back at its next start, unless the game still runs. Quitting Lathe during a game puts things back first.
- A tweak reverted by hand during the game is left alone. If the user switches profile during the game, tweaks in the new profile stay on.
- Dry run switches nothing. Apps are never installed.
- Lathe stays in the tray, and starts at sign-in, while Guard is on or a game is linked.
- The tray menu lists the profiles for switching by hand. It respects dry run and the restore point setting, and does not install apps.

## Command line

- `--status`: the changes Lathe made, which of them were reset, and the active profile.
- `--revert <id>...` and `--revert --all`.
- `--profile <name>`: same rules as switching in Settings, without apps. Danger Zone tweaks are skipped.
- Exit codes: 0 done, 1 something failed, 2 wrong usage.
- Settings saved by the command line are picked up by a running Lathe instead of being overwritten.

## Smart Optimize goals

- Competitive: lowest input and network latency. Streaming: recording stays available, no pop-ups or recent files on screen, upload bandwidth kept free. Battery life: laptops only.

## Approaches

- Watching for games: **polling a process snapshot** (chosen: no handles, no driver, no WMI), WMI process events (needs a permanent subscription and PowerShell or COM plumbing), or a launcher wrapper (breaks with Steam and Ubisoft Connect).
- Undo: **revert only what the launch changed** (chosen), or switch back to the previous profile (would also revert changes that have nothing to do with the game).

## Not included

Starting games from Lathe, per-game settings (0.6), switching tweaks that need a restart.
