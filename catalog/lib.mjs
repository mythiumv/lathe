// Authoring helpers for the tweak catalog. `npm run catalog` turns the
// category modules in ./src into src-tauri/catalog/catalog.json (definitions)
// and src/locales/en/tweaks.json (English text).

export const POL = "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows";
export const UPOL = "HKCU\\Software\\Policies\\Microsoft\\Windows";
export const CV = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion";
export const LCV = "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion";
export const ADV = `${CV}\\Explorer\\Advanced`;
export const CDM = `${CV}\\ContentDeliveryManager`;
export const EDGE = "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge";
export const CONSENT = `${LCV}\\CapabilityAccessManager\\ConsentStore`;
export const MMCSS = "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile";

const v = (kind, value) => (value === undefined || value === null ? null : { kind, value });

/** REG_DWORD. `def` is the Windows default used if no recorded state exists (omit = value absent). */
export const dword = (path, name, value, def) => ({ type: "reg", path, name, set: v("dword", value), default: v("dword", def) });
export const sz = (path, name, value, def) => ({ type: "reg", path, name, set: v("sz", value), default: v("sz", def) });
export const del = (path, name, def) => ({ type: "reg", path, name, set: null, default: def ?? null });
export const svc = (name, def = "manual", start = "disabled") => ({ type: "service", name, start, default: def });
export const task = (path) => ({ type: "task", path, enabled: false });
export const appx = (pkg) => ({ type: "appx", package: pkg });
/** NVIDIA driver setting. The driver can reset it, so it needs no default. */
export const nvidia = (setting, value) => ({ type: "driver", vendor: "nvidia", setting, value, default: null });
/** AMD driver setting. `def` is used if no recorded state exists. */
export const amd = (setting, value, def) => ({ type: "driver", vendor: "amd", setting, value, default: def });
export const cmd = (apply, revert, detect, extra = {}) => ({ type: "cmd", apply, revert, detect: detect ?? null, ...extra });

const ACTIVE = "(Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes').ActivePowerScheme";

/**
 * A power plan setting on the active plan. The value is read from
 * `powercfg /q`, which reports the effective value even when the plan still
 * uses its built-in default (the registry only holds values someone changed).
 * The labels are translated, so this takes the last two hex numbers in the
 * output, which are always the AC and then the DC index. Prints nothing when
 * the setting does not exist on this PC.
 */
export const powercfg = (sub, setting, value, def, ac = true) => {
  const which = ac ? "ac" : "dc";
  const read = `$h = [regex]::Matches((powercfg /q scheme_current ${sub} ${setting} | Out-String), '0x([0-9a-fA-F]{8})'); if ($h.Count -ge 2) { [Convert]::ToUInt32($h[$h.Count - ${ac ? 2 : 1}].Groups[1].Value, 16) }`;
  const set = (x) => `powercfg /set${which}valueindex scheme_current ${sub} ${setting} ${x}; powercfg /setactive scheme_current`;
  return cmd(set(value), set("{prev}"), `$(${read}) -eq ${value}`, { capture: read, default: String(def) });
};

/** Switch the active power plan, remembering the previous one. */
export const powerPlan = (guid, prepare = "", cleanup = "") =>
  cmd(`${prepare}powercfg /setactive ${guid}`, `powercfg /setactive {prev}${cleanup}`, `(${ACTIVE}) -eq '${guid}'`, {
    capture: ACTIVE,
    default: "381b4222-f694-41f0-9685-ff5bb260df2e",
  });

const OS = {
  all: { win10: true, win11: true },
  w10: { win10: true, win11: false },
  w11: { win10: false, win11: true },
};

export const SUB = {
  sleep: "238c9fa8-0aad-41ed-83f4-97be242c8f20",
  proc: "54533251-82be-4824-96c1-47b60b740d00",
  usb: "2a737441-1930-4402-8d77-b2bebba308a3",
  disk: "0012ee47-9041-4b5d-9b77-535fba8b1442",
  wifi: "19cbb8fa-5279-450e-9fac-8a3d5fedd0c1",
  buttons: "4f971e89-eebd-4455-a8de-9e59040e7347",
  saver: "de830923-a562-41af-a086-e3a2c1bad002",
  none: "fea3413e-7e05-4911-9a71-700331f1c294",
};

function autoVerified(actions) {
  const kinds = new Set();
  for (const a of actions) {
    if (a.type === "reg" && a.path.includes("\\Policies\\")) kinds.add("Group Policy registry value from the Microsoft administrative templates.");
    else if (a.type === "reg") kinds.add("Registry value written by the matching Windows setting.");
    else if (a.type === "service") kinds.add("Service start type via the Service Control Manager; skipped where the service is absent.");
    else if (a.type === "task") kinds.add("Scheduled task disabled with schtasks; skipped where the task is absent.");
    else if (a.type === "appx") kinds.add("Appx package removal for the current user with Remove-AppxPackage.");
    else if (a.type === "driver") kinds.add(a.vendor === "amd" ? "AMD Device Library eXtra (ADLX). Checked against AMD's headers, not on an AMD card." : "NVIDIA NVAPI driver settings, base profile.");
    else kinds.add("Built-in Windows command; detection reads the resulting state.");
  }
  return [...kinds].join(" ");
}

/**
 * Define a tweak.
 * opts: risk, os ('all'|'w10'|'w11'), min, max, reboot, tags, goals, hw,
 *       verified, recommended, warn (consequence text), vendorTool,
 *       group (tweaks in a group replace each other, such as power plans)
 */
export function t(id, name, desc, opts, actions) {
  const o = opts ?? {};
  const risk = o.risk ?? "safe";
  const os = { ...OS[o.os ?? "all"], minBuild: o.min ?? null, maxBuild: o.max ?? null };
  return {
    def: {
      id,
      risk,
      os,
      hw: o.hw ?? null,
      reboot: o.reboot ?? "none",
      tags: o.tags ?? [],
      goals: o.goals ?? [],
      verified: o.verified ?? autoVerified(actions),
      recommended: o.recommended ?? risk === "safe",
      vendorTool: o.vendorTool ?? null,
      ...(o.group ? { group: o.group } : {}),
      actions,
    },
    text: { name, desc, ...(o.warn ? { warn: o.warn } : {}) },
  };
}
