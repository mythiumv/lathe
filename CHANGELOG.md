# Changelog

## 0.6.0

### Added
- Game settings page, with Rainbow Six Siege as the first game. It suggests settings for your PC and goal, changes the ones you pick and can undo them.
- The page lists the results of Siege's own benchmark, with the change from the run before and the settings that differ. When the processor is the limit, it says that lower graphics settings will not help much.

## 0.5.0

### Added
- Five NVIDIA driver tweaks: maximum performance, low latency mode, texture filtering, shader cache size and V-Sync. They use the driver's own settings, so the NVIDIA app shows them too, and revert resets them.
- Five AMD driver tweaks: Anti-Lag, Chill, tessellation limit, Image Sharpening and V-Sync. Experimental: not tested on an AMD card yet.
- Smart Optimize suggests three of the NVIDIA tweaks for Competitive and one for Gaming.

## 0.4.0

### Added
- After a Windows update, Home lists the tweak settings that are different from before, also those Lathe never touched, and puts them back in one step. Danger Zone tweaks are listed but not put back from there.
- The Apps page shows which installed apps have an update, with both versions, and an Update all button.
- Monitor shows usage and memory for AMD and Intel graphics, read from the Windows performance counters. Not tested on AMD or Intel hardware yet.

## 0.3.0

### Added
- Game profiles: link a profile to one or more games. Lathe turns its tweaks on while the game runs and puts back exactly what it changed when the game closes, also after a crash. Only tweaks that work at once are switched; the profile dialog says how many. Lathe finds games by program name and never opens the game's process.
- The tray menu switches between profiles.
- Command line: `--status`, `--profile <name>`, `--revert <id>...` and `--revert --all`.
- Smart Optimize goals: Competitive, Streaming, and Battery life (laptops only).

### Changed
- Lathe stays in the tray and starts when you sign in while a profile is linked to a game, not only while Lathe Guard is on.

### Fixed
- Settings saved by the command line while Lathe is open are no longer overwritten.

## 0.2.0

### Added
- Ultra Performance goal in Smart Optimize: turns off visual effects, thumbnails, search indexing and background activity, and switches to the fastest power plan that fits the PC. Default, on the same page, puts back only what Ultra Performance changed.
- Apps page: install, update and uninstall common apps (browsers, chat, gaming, media, development, utilities) in one batch with winget. Installed apps are marked, and each result appears in Activity.
- Lathe Guard in Settings: keeps Lathe in the tray, checks your changes after start-up and every 6 hours, and either re-applies what Windows reset or asks first. Danger Zone tweaks are never re-applied automatically.
- Home warns when tweaks Lathe applied are no longer in place, which usually means Windows Update reset them, and offers to apply them again.
- Profiles in Settings: save the tweaks you have applied as a named set, such as Gaming or Work, and switch between sets. Switching applies the new set and reverts only the tweaks the previous profile had that the new one does not; tweaks in neither profile stay as they are.
- Profiles can include the curated apps installed when you save them. Switching to such a profile installs the apps that are missing; it never uninstalls apps.
- History in Activity: every batch of changes, with a button that rolls back to before it. Each tweak those batches touched goes back to how it was, and the dialog lists what will be reverted and applied again first.
- Six Material Design themes: Material 1, 2 and 3, each in light and dark, built from each version's published baseline palette. They use Roboto, now bundled with the app and available in the theme editor, and Material 1 and 2 use a new "Paper" shadow style.
- Nine new tweaks: hide Microsoft Rewards in Edge, stop Edge's promotional tabs, remove the news feed from Edge's new tab page, hide Edge's feedback button, stop Edge sending mistyped addresses, send Do Not Track from Edge, turn off Chrome usage statistics, hide the Settings Home page (Windows 11 23H2 and later), and always show all notification area icons (Windows 10).
- A Restart Explorer button on the last step of Smart Optimize and in the notification after applying changes, shown when the changes only need Explorer restarted. When they need a sign-out or a restart instead, the notification says so.
- Themes can change the layout, not only the colours. Layout styles: classic, floating sidebar, icon rail (widens on hover), and tiles (Home shows categories as large tiles). Top navigation has pill tabs and a narrower page. Set it in the theme editor under Layout style.
- Picking a theme now applies its layout. Navigation position in Settings can still override it afterwards.
- 24 themes: One Dark, Deep Ocean, Ember, Slate, Midnight Violet, Monochrome Dark, Sakura, Mint, Sand and Monochrome Light, plus layout themes Aqua Glass, Graphite and Lagoon (floating), Studio (floating, right), Southpaw (right sidebar), Bloom, Bloom Night, Citrus and Arcade (tiles), Carbon, Linen and Ink (icon rail), Horizon (top tabs) and Aurora (top tabs, floating).
- Two more layout styles: dock (a floating icon bar at the bottom, with category tiles on Home) and flat (no cards; sections separated by rules, with large headings). Themes: Harbor, Orbit and Pop (dock), Editorial, Noir and Blueprint (flat), Matcha (tiles), Cobalt (icon rail, right), Copper (floating) and Glacier (top tabs, floating).
- Monitor lists the programs that use the most processor time and memory.
- Profiles can be renamed, and their tweaks replaced with the ones applied now.
- The Activity log can be searched and exported as a text file.
- Cleanup covers the caches of every Edge and Chrome profile, not only the first one.
- Icon-only navigation keeps each item's name for screen readers and shows it as a tooltip.
- The Themes page has a Layouts section. Theme previews show the layout, and each card names it.

### Changed
- Search finds the words you type in any order, and also finds your own themes.
- Deleting a benchmark snapshot asks first, and a failed delete is reported instead of the snapshot disappearing until the next visit.
- The Activity log describes each entry in plain words and no longer repeats "applied" next to the Applied label.
- Smart Optimize groups its review list by category, with a Select all / Select none button per group, and marks each change that needs an Explorer restart, a sign-out or a restart. The bar at the bottom says the strongest restart your selection needs, and the finished step says what to do next. When the changes only need Explorer restarted, a button restarts it. The review list can be searched, and its category headings stay in view while you scroll.
- Smart Optimize: steps change as fast as pages do, instead of showing an empty page for about a second. The first step offers a benchmark snapshot before anything changes, so there is something to compare with afterwards. The review list only explains a choice when it depends on your hardware. The review list has a Select all / Select none button.
- With dry run on, the apply buttons say "Run dry run", and Smart Optimize no longer says changes were applied.
- Notifications show an icon for their type and a close button. Messages with several lines keep their line breaks.
- Themes, Activity, Network activity and Settings stay at the bottom of the sidebar when the window is too short for the whole list.
- Deleting a custom theme asks first. Theme card buttons show their names on hover.
- The theme editor names fonts, shadows, backdrops and motion options in plain words.
- Disabled buttons no longer look like faded primary buttons.
- The review dialog lines up the Now and After columns across all tweaks.
- Cleanup shows "Deleting…" while it deletes, and large file counts use digit grouping.
- Activity: "Revert all" asks first and says how many changes it reverts. Log entries name the tweak and show the action in plain words; errors are marked in red. Home's recent activity does the same.
- Benchmark: the comparison shows the change in percent for each measurement, green when lower (better) and red when higher. Unnamed snapshots after the first are numbered instead of all being called "Before tweaks".
- Icon rail themes: icons are larger (20 px) and centred in the rail, and stay in place when it widens. The search icon matches the size of the other navigation icons.
- Dock themes: a divider now separates Themes, Activity, Network activity and Settings from the tools, like the other groups. On the tile home screen the tool cards use the same icon tiles as the category cards.
- Dialogs start in their text field, so a share code can be pasted straight away, and Tab stays inside the dialog. The dialog box no longer shows a focus outline around itself. The share-code dialogs have a Cancel button and cannot be confirmed while empty.
- Error messages no longer start with "Error:".
- Smoother motion: press feedback and the applied marker ease out instead of bouncing, and the per-core bars on Monitor animate without re-laying out the page.

### Removed

- The language picker. Lathe is now English only.

### Fixed
- Security: values in Lathe's record of your changes are checked before a revert uses them, so an edited file cannot run commands as administrator.
- Lathe Guard checks the current scheduled tasks and apps instead of a list from when it started.
- Choosing another power plan no longer makes Home and Lathe Guard report the previous one as reset, and Guard no longer switches between the two.
- A command-line or scheduled run while Lathe is open no longer overwrites the record of your changes.
- Changes stay in the queue when a batch stops because of an error. Only what worked leaves it.
- Reverting a tweak whose definition changed in an update sets the Windows default, instead of doing nothing and forgetting the change.
- A damaged settings file is kept as a copy and logged instead of being replaced without a word.
- Checking for updates by hand offers to install what it finds, and a failed update says why.
- A dry run no longer marks a profile as active, and apps show their names instead of winget IDs.
- The selected result in the search window stays in view when you use the arrow keys.
- Reverting changes now says "reverted" instead of "applied".
- "Hide the boot logo and spinner" now shows the right state on Windows in languages other than English. It used to look for the English word "Yes", which bcdedit translates.
- Opening a tweak's details no longer makes the switches below it fly loose for a moment.
- Queuing a tweak no longer makes its row taller, so the rows below stay where they are.
- If the restore point before a batch cannot be created (for example because System Protection is off), Lathe now says so. Before, the batch went ahead without one and only the Activity log mentioned it.
- A batch that names a tweak Lathe does not know reports it as failed instead of skipping it, so the counts in the result message add up.
- The record of what each tweak replaced, and the settings file, are flushed to disk before they replace the old file. Before, a power cut at the wrong moment could leave an empty file.
- The activity and network logs no longer grow without limit: past 2 MB they keep their newest half.
- If settings cannot be saved, the Activity log says so instead of the change being lost silently.
- Leaving Startup apps while its scheduled tasks were still loading could leave a blank page until the app restarted. Any page that finished loading while you navigated away could cause the same.
- Pages change faster: the old page now fades out in 0.12 s instead of using the slower spring, so moving between pages takes about 0.2 s instead of 0.7 s.
- Pages no longer scroll sideways for a moment while sliding in.
- The theme editor names layout, navigation position and density options in plain words.
- With navigation at the top or in the dock, the mouse wheel scrolls the bar sideways, and the current page's tab scrolls into view. Before, items past the window edge could not be reached with a mouse.
- Drop-down menus now use the theme's colours, border and shape, instead of the plain Windows menu.
- Text fields and drop-downs are the same height as buttons.
- Danger buttons change colour on hover, like other buttons.
- Checkboxes and sliders use the theme's accent colour everywhere.
- A dry run no longer empties the queue, so you can turn dry run off and apply the same changes. Queued reverts are not part of a dry run, and the progress bar no longer counts them.
- The setup wizard no longer creates a restore point during a dry run.
- If the change preview fails to load, Lathe shows the error. Before, the queue review said "Loading" forever and the wizard failed silently.
- A failed Cleanup scan shows an error. A file list that fails to load shows as empty instead of loading forever.
- On Startup apps, scheduled tasks no longer disappear when they load before the other entries.
- Importing a preset or theme file that is not valid JSON shows an error. Before, nothing happened. Saving a file that fails shows an error too.
- Deleting a custom theme that was picked for dark or light mode under "Follow system" switches that mode back to the default theme.

## 0.1.2

### Fixed
- Reverting after applying both "Visual effects: best performance" and "Turn off window animations" left animations off. The two tweaks no longer share settings, and a test prevents any overlap.
- Power plan tweaks now record the setting's real previous value, even when the plan still uses Windows defaults. Before, revert could set a generic default instead (for example 5% minimum processor state where the PC had 0%).
- Reverting the Ultimate Performance plan also removes the plan Lathe added.
- Applying a preset from the command line no longer overwrites the saved original state of tweaks that were already applied.
- If Lathe cannot save the previous state of a change (for example, a full disk), it undoes the change and reports it.
- An unreadable state file is kept as `state.unreadable-<time>.json` instead of being replaced.
- Cleanup refuses folders that are not real cache or temp folders, even if environment variables such as TEMP point somewhere else.

### Accessibility
- Faint text and status colours meet WCAG AA contrast (4.5:1) in all 33 themes.
- Skip to content link; the command palette closes on Escape and returns focus.
- Tweak rows and theme cards no longer nest buttons; Settings controls have labels.
- High Contrast themes show the Home dial clearly.


## 0.1.1

- The sidebar search button now reads "Search" and keeps the Ctrl K shortcut on one line. Before, both wrapped onto two lines at the default sidebar width.

## 0.1.0

First public release.
