import { t, dword, sz, CV, ADV, UPOL } from "../lib.mjs";

export const category = "taskbar";
const o = (extra) => ({ reboot: "explorer", ...extra });
const BLOCKED = "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Shell Extensions\\Blocked";
const XPOL = "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Explorer";
const verb = (root, label, command) => [
  sz(`HKLM\\SOFTWARE\\Classes\\${root}\\shell\\LatheTakeOwnership`, "", label),
  sz(`HKLM\\SOFTWARE\\Classes\\${root}\\shell\\LatheTakeOwnership`, "HasLUAShield", ""),
  sz(`HKLM\\SOFTWARE\\Classes\\${root}\\shell\\LatheTakeOwnership`, "NoWorkingDirectory", ""),
  sz(`HKLM\\SOFTWARE\\Classes\\${root}\\shell\\LatheTakeOwnership\\command`, "", command),
  sz(`HKLM\\SOFTWARE\\Classes\\${root}\\shell\\LatheTakeOwnership\\command`, "IsolatedCommand", command),
];

export default [
  t("taskbar.align_left", "Align taskbar icons to the left", "Moves the Start button and taskbar icons to the left edge, like Windows 10.", o({ os: "w11", recommended: false }), [dword(ADV, "TaskbarAl", 0, 1)]),
  t("taskbar.hide_task_view", "Hide the Task View button", "Removes the Task View button. Win+Tab still opens Task View.", o({ goals: ["balanced", "gaming"] }), [dword(ADV, "ShowTaskViewButton", 0, 1)]),
  t("taskbar.hide_chat", "Hide the Chat (Teams) button", "Removes the Chat button from the Windows 11 taskbar.", o({ os: "w11", max: 22631, goals: ["balanced", "gaming", "work"] }), [dword(ADV, "TaskbarMn", 0, 1)]),
  t("taskbar.search_icon", "Show search as an icon", "Replaces the taskbar search box with a search icon, freeing taskbar space.", o({ goals: ["balanced", "gaming"] }), [dword(`${CV}\\Search`, "SearchboxTaskbarMode", 1, 2)]),
  t("taskbar.hide_copilot", "Hide the Copilot button", "Removes the Copilot button from the taskbar.", o({ os: "w11", min: 22621, goals: ["balanced", "gaming", "work"] }), [dword(ADV, "ShowCopilotButton", 0, 1)]),
  t("taskbar.end_task", "Add \"End task\" to taskbar right-click", "Adds an End task option to taskbar app menus to close frozen apps without Task Manager.", o({ os: "w11", min: 22631, goals: ["work", "gaming"] }),
    [dword(`${ADV}\\TaskbarDeveloperSettings`, "TaskbarEndTask", 1)]),
  t("taskbar.classic_context_menu", "Classic right-click menu", "Restores the full Windows 10 style context menu in File Explorer, without the \"Show more options\" step.",
    o({ os: "w11", goals: ["work", "balanced"], verified: "Empty InprocServer32 override for the Windows 11 context menu COM class {86ca1aa0-34aa-4e8b-a509-50c905bae2a2}." }),
    [sz("HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32", "", "")]),
  t("taskbar.start_more_pins", "Show more pins in Start", "Gives the pinned section of Start more room by shrinking Recommended.", o({ os: "w11", min: 22621 }), [dword(ADV, "Start_Layout", 1, 0)]),
  t("taskbar.start_no_iris", "Hide tips and app promotions in Start", "Removes recommendations for tips, shortcuts and new apps from Start.", o({ os: "w11", min: 22621, goals: ["balanced", "privacy", "gaming", "work"] }),
    [dword(ADV, "Start_IrisRecommendations", 0, 1)]),
  t("taskbar.start_no_recent_apps", "Hide recently added apps in Start", "Start no longer lists newly installed apps.", o({ recommended: false }), [dword(XPOL, "HideRecentlyAddedApps", 1)]),
  t("taskbar.start_no_most_used", "Hide most used apps in Start", "Start no longer shows a most used apps list.", o({ recommended: false, os: "w11" }), [dword(XPOL, "ShowOrHideMostUsedApps", 2)]),
  t("taskbar.start_no_recent_items", "Hide recent files in Start and jump lists", "Start, jump lists and File Explorer no longer show recently opened items.", o({ goals: ["privacy", "streaming"] }), [dword(ADV, "Start_TrackDocs", 0, 1)]),
  t("taskbar.start_no_account_notifications", "Hide account notifications in Start", "Removes Microsoft account prompts from the Start menu.", o({ os: "w11", min: 22621, goals: ["balanced", "privacy"] }),
    [dword(ADV, "Start_AccountNotifications", 0, 1)]),
  t("taskbar.small_icons", "Use small taskbar buttons", "Makes the Windows 10 taskbar thinner with smaller icons.", o({ os: "w10", recommended: false }), [dword(ADV, "TaskbarSmallIcons", 1, 0)]),
  t("taskbar.never_combine", "Never combine taskbar buttons", "Shows a separate labelled button for each window.", o({ recommended: false }), [dword(ADV, "TaskbarGlomLevel", 2, 0)]),
  t("taskbar.clock_seconds", "Show seconds in the clock", "Shows seconds in the taskbar clock. Uses slightly more power.", o({ recommended: false, risk: "moderate" }), [dword(ADV, "ShowSecondsInSystemClock", 1, 0)]),
  t("taskbar.hide_meet_now", "Hide Meet Now", "Removes the Meet Now icon from the Windows 10 notification area.", o({ os: "w10", goals: ["balanced", "work", "gaming"] }),
    [dword(`${CV}\\Policies\\Explorer`, "HideSCAMeetNow", 1)]),
  t("taskbar.hide_people", "Hide the People bar", "Removes the People button from the Windows 10 taskbar.", o({ os: "w10", goals: ["balanced", "gaming"] }), [dword(`${UPOL}\\Explorer`, "HidePeopleBar", 1)]),
  t("taskbar.search_highlights", "Disable search highlights", "Removes daily illustrations and trending searches from the search box and search home.", o({ goals: ["balanced", "privacy", "work", "gaming", "streaming"] }),
    [dword(`${CV}\\SearchSettings`, "IsDynamicSearchBoxEnabled", 0, 1)]),
  t("taskbar.take_ownership", "Add \"Take ownership\" to the context menu", "Adds a right-click option to take ownership of files and folders and grant administrators full control. Use with care on system files.",
    { risk: "advanced", recommended: false, verified: "Standard shell verb registration under HKLM\\SOFTWARE\\Classes; removed completely on revert." },
    [...verb("*", "Take ownership", 'cmd.exe /c takeown /f "%1" && icacls "%1" /grant *S-1-5-32-544:F'),
     ...verb("Directory", "Take ownership", 'cmd.exe /c takeown /f "%1" /r /d y && icacls "%1" /grant *S-1-5-32-544:F /t /c /q')]),
  t("taskbar.no_give_access", "Remove \"Give access to\" from the context menu", "Hides the network sharing entry from the right-click menu.", o({ recommended: false }),
    [sz(BLOCKED, "{f81e9010-6ea4-11ce-a7ff-00aa003ca9f6}", "")]),
  t("taskbar.no_previous_versions", "Remove \"Restore previous versions\" from the context menu", "Hides Restore previous versions from the right-click menu and Properties.", o({ recommended: false }),
    [sz(BLOCKED, "{596AB062-B4D2-4215-9F74-E9109B0A8153}", "")]),
  t("taskbar.no_share", "Remove \"Share\" from the context menu", "Hides the Share entry from the Windows 10 right-click menu.", o({ os: "w10", recommended: false }),
    [sz(BLOCKED, "{e2bf9676-5f8f-435c-97eb-11607a5bedf7}", "")]),
  t("taskbar.show_all_tray_icons", "Always show all notification area icons", "Shows every icon in the notification area instead of hiding some behind an arrow.",
    { os: "w10", reboot: "explorer", recommended: false }, [dword(`${CV}\\Explorer`, "EnableAutoTray", 0, 1)]),
];
