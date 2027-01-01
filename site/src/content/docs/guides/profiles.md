---
title: "Profiles and games"
description: "Named sets of tweaks, and turning one on while a game runs."
---

A profile is a named set of tweaks, such as Gaming or Work.

## Save and switch

Open **Settings > Profiles** and choose **Save current as profile**. The profile holds the tweaks applied now, without the Danger Zone.

Switching applies the new profile's tweaks and reverts only those the previous profile had and the new one does not. Tweaks in neither profile stay as they are. You can switch in Settings, from the tray menu, or with `lathe.exe --profile <name>`. Only Settings installs a profile's missing apps.

## Link a game

Choose **Edit profile**, then **Add a game**, and pick the game's `.exe`. While the game runs, the profile is on. When it closes, Lathe puts back exactly what it changed.

To keep tweaks for the game only:

1. Apply the tweaks you want while playing and save them as a profile, such as Gaming.
2. Revert the ones you do not want the rest of the time, or switch to another profile.
3. Link the game to the Gaming profile.

Good to know:

- Only tweaks that work at once are switched. Tweaks that need a restart, a sign-out or an Explorer restart are not. The dialog says how many of the profile's tweaks switch.
- Tweaks that were on before the game started stay on afterwards.
- If Lathe or the PC stops during a game, Lathe puts things back the next time it starts.
- Lathe looks for the game by its file name only. It never opens or changes the game's process.
- With dry run on, nothing is switched.
- Every switch is listed in **Activity**.

## Command line

Run these from an administrator terminal:

| Command | What it does |
| --- | --- |
| `lathe.exe --status` | Lists the changes Lathe made and which were reset |
| `lathe.exe --profile <name>` | Switches to a saved profile |
| `lathe.exe --revert <id>` | Reverts one or more tweaks |
| `lathe.exe --revert --all` | Reverts every change Lathe made |

The exit code is 0 when everything worked, 1 when something failed, and 2 for wrong usage. The command line does not follow the dry run setting.
