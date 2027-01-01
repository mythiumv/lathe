---
title: "Lathe Guard"
description: "Keep your changes in place after Windows updates."
---

Windows Update sometimes resets settings that Lathe changed. Lathe Guard notices and puts them back, or asks you first.

## Turn it on

Open **Settings > Lathe Guard** and switch on **Keep Lathe Guard running**. Guard then:

- adds a tray icon and keeps running there when you close the window;
- starts at sign-in through an elevated scheduled task named "Lathe Guard";
- checks 2 minutes after it starts and then every 6 hours;
- runs as a single instance: starting Lathe again focuses the existing window.

Lathe closes to the tray while Guard is on or a profile is [linked to a game](../profiles/). The tray menu has Open Lathe, Check now, Switch profile and Quit Lathe.

## Modes

- **Re-apply automatically**: tweaks Windows reset are applied again.
- **Ask first**: Lathe only tells you. Apply them from Home when you are ready.

Danger Zone tweaks are never re-applied automatically, in either mode. Guard reports them instead.

## What Guard checks

Guard checks only tweaks that Lathe applied and recorded. A tweak counts as reset when its record exists but the live value no longer matches. Tweaks that your Windows build no longer supports are skipped.

## After a Windows update

With or without Guard, Lathe remembers the state of every tweak. When the Windows build changes, Home lists the settings that are different from before, including those you never changed with Lathe. **Show** opens the list and puts them back. Danger Zone tweaks are listed but left alone.

Changes you made by hand around the time of the update are listed too.

## After a check

- Every re-apply is logged in **Activity > History** as "reapplied by Guard". You can roll it back from there.
- When a check finds something, Lathe shows a Windows notification. If the Windows build changed since the last check, it starts with "After a Windows update: ".
- **Check now** in Settings runs a check at once.
