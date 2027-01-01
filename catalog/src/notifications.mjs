import { t, dword, sz, CV, LCV, CDM } from "../lib.mjs";

export const category = "notifications";
const NOTIF = `${CV}\\Notifications\\Settings`;
const PUSH_POLICY = "HKCU\\Software\\Policies\\Microsoft\\Windows\\CurrentVersion\\PushNotifications";

export default [
  t("notify.tips", "Disable tips and suggestions notifications", "Stops Windows from showing tips, tricks and suggestions as notifications.",
    { goals: ["balanced", "work", "gaming", "privacy", "competitive", "streaming"] }, [dword(CDM, "SubscribedContent-338389Enabled", 0, 1), dword(CDM, "SoftLandingEnabled", 0, 1)]),
  t("notify.welcome", "Disable the Windows welcome experience", "Stops the full-screen \"what's new\" experience after updates.",
    { goals: ["balanced", "work", "gaming", "streaming"] }, [dword(CDM, "SubscribedContent-310093Enabled", 0, 1)]),
  t("notify.finish_setup", "Disable \"finish setting up your device\"", "Stops the reminder screen that suggests Microsoft services after updates.",
    { goals: ["balanced", "work", "gaming", "privacy", "streaming"] }, [dword(`${CV}\\UserProfileEngagement`, "ScoobeSystemSettingEnabled", 0)]),
  t("notify.startup_app", "Disable new startup app notifications", "Stops the notification shown when an app adds itself to startup.",
    { risk: "moderate", os: "w11" }, [dword(`${NOTIF}\\Windows.SystemToast.StartupApp`, "Enabled", 0)]),
  t("notify.lock_screen", "Hide notifications on the lock screen", "Notifications are no longer shown while the PC is locked.",
    { goals: ["privacy", "work"] }, [dword(NOTIF, "NOC_GLOBAL_SETTING_ALLOW_TOASTS_ABOVE_LOCK", 0, 1)]),
  t("notify.sounds", "Mute notification sounds", "Notifications still appear but no longer play a sound.",
    { risk: "moderate" }, [dword(NOTIF, "NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND", 0, 1)]),
  t("notify.suggested_actions", "Disable suggested actions", "Stops the pop-up offering actions when you copy a date or phone number.",
    { os: "w11", goals: ["balanced", "work", "streaming"] }, [dword(`${CV}\\SmartActionPlatform\\SmartClipboard`, "Disabled", 1)]),
  t("notify.account_settings", "Disable account notifications in Settings", "Removes Microsoft account promotions from the Settings home page.",
    { os: "w11", min: 22621, goals: ["balanced", "privacy"] }, [dword(`${CV}\\SystemSettings\\AccountNotifications`, "EnableAccountNotifications", 0)]),
  t("notify.all_toasts", "Turn off all app notifications", "Disables toast notifications from all apps. Alarms and reminders will not pop up.",
    { goals: ["streaming"], risk: "moderate" }, [dword(`${CV}\\PushNotifications`, "ToastEnabled", 0, 1)]),
  t("notify.security_enhanced", "Hide non-critical Windows Security notifications", "Windows Security only notifies you about critical events, not summaries.",
    { risk: "moderate" }, [dword("HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows Defender Security Center\\Notifications", "DisableEnhancedNotifications", 1)]),
  t("notify.live_tiles", "Disable live tiles", "Stops Start tiles from downloading live updates.",
    { os: "w10", goals: ["balanced", "privacy"] }, [dword(PUSH_POLICY, "NoTileApplicationNotification", 1)]),
  t("notifications.settings_home", "Hide the Home page in Settings", "Removes the Settings Home page, which promotes Game Pass, Microsoft 365 and OneDrive. Settings opens to System instead. Replaces any other Settings pages your organisation has hidden; revert restores them.",
    { risk: "moderate", os: "w11", min: 22631, verified: "SettingsPageVisibility policy (Settings Page Visibility in the Control Panel templates); hide:home removes the Home page added in 23H2." }, [sz(`${LCV}\\Policies\\Explorer`, "SettingsPageVisibility", "hide:home")]),
];
