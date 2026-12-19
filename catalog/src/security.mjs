import { t, dword, cmd, LCV } from "../lib.mjs";

export const category = "security";
const LSA = "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Lsa";
const SYS = `${LCV}\\Policies\\System`;
const feature = (name) =>
  cmd(`Disable-WindowsOptionalFeature -Online -FeatureName ${name} -NoRestart | Out-Null`,
      `Enable-WindowsOptionalFeature -Online -FeatureName ${name} -NoRestart -All | Out-Null`,
      // Without elevation the query fails; throw so the state reads Unknown instead of a false "applied".
      `if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators')) { throw 'Needs administrator rights' }; $f = Get-WindowsOptionalFeature -Online -FeatureName ${name} -ErrorAction SilentlyContinue; (-not $f) -or ($f.State -eq 'Disabled') -or ($f.State -eq 'DisabledWithPayloadRemoved')`);

export default [
  t("sec.smb1", "Remove SMBv1", "Disables the obsolete SMB 1.0 file sharing protocol exploited by WannaCry. Very old NAS devices may need it.",
    { goals: ["balanced", "work", "privacy"], reboot: "reboot" }, [feature("SMB1Protocol")]),
  t("sec.autorun", "Disable AutoRun on all drives", "Stops programs on USB drives and discs from running automatically.",
    { goals: ["balanced", "work", "privacy"] },
    [dword(`${LCV}\\Policies\\Explorer`, "NoDriveTypeAutoRun", 255), dword(`${LCV}\\Policies\\Explorer`, "NoAutorun", 1)]),
  t("sec.insecure_guest", "Block insecure guest logons to shares", "Stops connecting to network shares without credentials. Some old NAS boxes rely on guest access.",
    { goals: ["work"], risk: "moderate" }, [dword("HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\LanmanWorkstation", "AllowInsecureGuestAuth", 0)]),
  t("sec.remote_assistance", "Disable Remote Assistance", "Prevents others from being invited to view or control this PC through Remote Assistance. Quick Assist is not affected.",
    { goals: ["balanced", "privacy"] }, [dword("HKLM\\SYSTEM\\CurrentControlSet\\Control\\Remote Assistance", "fAllowToGetHelp", 0, 1)]),
  t("sec.rdp_off", "Make sure Remote Desktop is off", "Turns off incoming Remote Desktop connections. This is the default on Windows Home.",
    { goals: ["privacy"], risk: "moderate", recommended: false }, [dword("HKLM\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server", "fDenyTSConnections", 1, 1)]),
  t("sec.smb_signing", "Require SMB signing (client)", "Requires signed SMB traffic when connecting to shares, protecting against tampering. Some older NAS devices do not support it.",
    { risk: "moderate", recommended: false }, [dword("HKLM\\SYSTEM\\CurrentControlSet\\Services\\LanmanWorkstation\\Parameters", "RequireSecuritySignature", 1, 0)]),
  t("sec.wdigest", "Don't store WDigest credentials in memory", "Makes sure plain-text WDigest credentials are not kept in memory, which credential-dumping tools target. This is the default on supported Windows versions.",
    { goals: ["balanced", "work", "privacy"] }, [dword("HKLM\\SYSTEM\\CurrentControlSet\\Control\\SecurityProviders\\WDigest", "UseLogonCredential", 0)]),
  t("sec.lsa_protection", "Enable LSA protection", "Runs the Local Security Authority as a protected process so other programs cannot read credentials from it. A few older drivers and plug-ins may fail to load.",
    { risk: "moderate", reboot: "reboot", recommended: false }, [dword(LSA, "RunAsPPL", 1)]),
  t("sec.uac_always_notify", "UAC: always notify", "User Account Control asks on the secure desktop whenever an app or a Windows setting requests administrator rights.",
    { risk: "moderate", recommended: false }, [dword(SYS, "ConsentPromptBehaviorAdmin", 2, 5)]),
  t("sec.clear_pagefile", "Clear the page file at shutdown", "Wipes the page file at shutdown so data from memory is not left on disk. Shutdown takes longer.",
    { risk: "moderate", recommended: false, reboot: "reboot" }, [dword("HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Memory Management", "ClearPageFileAtShutdown", 1, 0)]),
  t("sec.wsh_off", "Disable Windows Script Host", "Blocks .vbs and .js scripts from running through Windows Script Host, a common malware path. Some installers and sign-in scripts use it.",
    { risk: "advanced", recommended: false }, [dword("HKLM\\SOFTWARE\\Microsoft\\Windows Script Host\\Settings", "Enabled", 0)]),
  t("sec.powershell_v2", "Remove PowerShell 2.0", "Removes the legacy PowerShell 2.0 engine, which lacks modern security logging. Already gone on Windows 11 24H2.",
    { goals: ["balanced", "work"] }, [feature("MicrosoftWindowsPowerShellV2Root")]),
  t("sec.ntlmv2_only", "Send NTLMv2 responses only", "Refuses the weaker LM and NTLMv1 authentication. Very old network devices may stop working.",
    { risk: "advanced", recommended: false }, [dword(LSA, "LmCompatibilityLevel", 5)]),
  t("sec.restrict_anonymous", "Restrict anonymous enumeration of shares", "Anonymous users can no longer list accounts and shares on this PC.",
    { risk: "moderate", recommended: false }, [dword(LSA, "RestrictAnonymous", 1, 0)]),
  t("sec.pua_protection", "Block potentially unwanted apps", "Turns on Microsoft Defender's potentially unwanted app (PUA) blocking, which stops adware and bundleware.",
    { goals: ["balanced", "work", "privacy"], verified: "Set-MpPreference -PUAProtection; previous value restored on revert." },
    [cmd("Set-MpPreference -PUAProtection Enabled", "Set-MpPreference -PUAProtection {prev}", "(Get-MpPreference).PUAProtection -eq 1",
         { capture: "(Get-MpPreference).PUAProtection", default: "0" })]),
  t("sec.ctrl_alt_del", "Require Ctrl+Alt+Del to sign in", "Requires pressing Ctrl+Alt+Del before signing in, which guarantees you are typing into the real sign-in screen.",
    { risk: "moderate", recommended: false }, [dword(SYS, "DisableCAD", 0)]),
];
