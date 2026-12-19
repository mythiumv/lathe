import { t, svc, dword } from "../lib.mjs";

export const category = "services";
const s = (name, label, desc, def, o = {}) =>
  t(`svc.${name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`, `Disable ${label}`, desc, { tags: ["service"], risk: "moderate", ...o }, [svc(name, def)]);

export default [
  s("Fax", "Fax service", "Only needed to send or receive faxes through a fax modem.", "manual", { risk: "safe", goals: ["balanced", "gaming", "work"] }),
  s("RemoteRegistry", "Remote Registry", "Prevents remote users from editing this PC's registry. Disabled by default on most Windows installs.", "disabled", { risk: "safe", goals: ["balanced", "gaming", "work", "privacy"] }),
  s("RetailDemo", "Retail Demo service", "Only used by store display PCs in retail demo mode.", "manual", { risk: "safe", goals: ["balanced", "gaming", "work"] }),
  s("WMPNetworkSvc", "Windows Media Player network sharing", "Shares Windows Media Player libraries with other devices. Not present on newer builds.", "manual", { risk: "safe", goals: ["balanced", "gaming"] }),
  s("wisvc", "Windows Insider Service", "Only needed if you are enrolled in the Windows Insider Program.", "manual", { risk: "safe", goals: ["balanced", "gaming"] }),
  s("AJRouter", "AllJoyn Router", "Legacy IoT device communication service; removed in newer builds.", "manual", { risk: "safe", goals: ["balanced", "gaming"] }),
  s("diagnosticshub.standardcollector.service", "Diagnostics Hub collector", "Collects diagnostics for Visual Studio and F12 developer tools.", "manual", { risk: "safe", goals: ["balanced", "gaming", "privacy"] }),
  s("Spooler", "Print Spooler", "Turns off printing and print-to-PDF. Only disable if you never print. Also closes past print-spooler vulnerabilities.", "auto"),
  s("lfsvc", "Geolocation service", "Apps can no longer determine your location.", "manual", { goals: ["privacy"] }),
  s("WbioSrvc", "Windows Biometric service", "Disables fingerprint and face sign-in (Windows Hello biometrics).", "manual"),
  s("PhoneSvc", "Phone service", "Manages telephony state for apps such as Phone Link calling.", "manual"),
  s("SharedAccess", "Internet Connection Sharing", "Disables sharing your connection with other devices and can affect Mobile hotspot and some VM networking.", "manual"),
  s("icssvc", "Mobile hotspot service", "Turns off the ability to share your connection as a Wi-Fi hotspot.", "manual"),
  s("WerSvc", "Windows Error Reporting service", "Stops collecting error reports locally and sending them.", "manual", { goals: ["privacy"] }),
  s("TrkWks", "Distributed Link Tracking Client", "Maintains shortcuts to files moved between NTFS volumes on a network. Rarely needed at home.", "auto"),
  s("SEMgrSvc", "Payments and NFC service", "Manages NFC-based payments. Not used on most PCs.", "manual"),
  s("CscService", "Offline Files", "Keeps copies of network files available offline. Only used on managed networks.", "manual"),
  s("WpcMonSvc", "Parental Controls", "Enforces Microsoft Family Safety restrictions. Do not disable on a child's account.", "manual"),
  s("SCardSvr", "Smart Card", "Disables smart card readers, used for some work sign-ins and ID cards.", "manual"),
  s("WalletService", "Wallet service", "Used by the legacy Wallet feature.", "manual"),
  s("PrintNotify", "Printer extensions and notifications", "Shows printer pop-ups and vendor extensions. Printing still works without it.", "manual"),
  s("Netlogon", "Netlogon", "Needed only when this PC is joined to a domain.", "manual", { risk: "advanced" }),
  s("fhsvc", "File History service", "Disables File History backups. Only disable if you use another backup tool.", "manual", { risk: "advanced" }),
  t("svc.wu_drivers", "Exclude drivers from Windows Update", "Windows Update stops installing driver updates. Install drivers from your hardware vendor instead.",
    { risk: "moderate", tags: ["updates"] }, [dword("HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate", "ExcludeWUDriversInQualityUpdate", 1)]),
];
