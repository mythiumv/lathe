export type Risk = "safe" | "moderate" | "advanced" | "dangerous";
export type TweakState = "applied" | "notapplied" | "partial" | "unavailable" | "unknown";

export type RegValue =
  | { kind: "dword" | "qword"; value: number }
  | { kind: "sz" | "expandsz"; value: string }
  | { kind: "multisz"; value: string[] }
  | { kind: "binary"; value: number[] };

export type Action =
  | { type: "reg"; path: string; name: string; set: RegValue | null; default: RegValue | null }
  | { type: "service"; name: string; start: string; default: string | null }
  | { type: "task"; path: string; enabled: boolean }
  | { type: "appx"; package: string }
  | { type: "driver"; vendor: "nvidia" | "amd"; setting: string; value: number; default: number | null }
  | { type: "cmd"; apply: string; revert: string; detect: string | null };

export interface Tweak {
  id: string;
  category: string;
  risk: Risk;
  os: { win10: boolean; win11: boolean; minBuild: number | null; maxBuild: number | null };
  hw: { cpu?: string | null; gpu?: string | null; chassis?: string | null } | null;
  reboot: "none" | "explorer" | "signout" | "reboot";
  tags: string[];
  goals: string[];
  verified: string;
  recommended: boolean;
  vendorTool: string | null;
  /** Tweaks in the same group replace each other, such as power plans. */
  group?: string;
  actions: Action[];
  osOk: boolean;
  hwOk: boolean;
  /** Can be switched while a linked game starts. */
  live: boolean;
}

export interface Change {
  target: string;
  from: string;
  to: string;
}

export interface Progress {
  index: number;
  total: number;
  id: string;
  ok: boolean;
  error: string | null;
}

export interface AppEntry {
  id: string;
  name: string;
  category: string;
  desc: string;
}

export interface SiegeReport {
  ts: string;
  avg: number;
  min: number;
  max: number;
  cpuMs: number;
  gpuMs: number;
  settings: Record<string, string>;
}

export interface Siege {
  values: Record<string, string>;
  running: boolean;
  /** How many settings undo would put back. */
  undo: number;
  reports: SiegeReport[];
}

export interface AppUpdate {
  id: string;
  from: string;
  to: string;
}

/** Tweaks whose state differs since Windows was updated. */
export interface UpdateReport {
  from: string;
  to: string;
  /** `was`: the tweak was on before the update. */
  changes: { id: string; was: boolean }[];
}

export interface BatchResult {
  ok: string[];
  failed: [string, string][];
  restorePoint: string | null;
  /** A requested restore point failed; the batch went ahead without one. */
  restorePointError?: string | null;
}

export interface Hardware {
  osName: string;
  displayVersion: string;
  build: number;
  ubr: number;
  isWin11: boolean;
  cpuName: string;
  cpuVendor: string;
  cores: number;
  threads: number;
  hybrid: boolean;
  gpus: { name: string; vendor: string }[];
  ramBytes: number;
  disks: { model: string; kind: string; size: number }[];
  laptop: boolean;
  hasBattery: boolean;
}

export interface AppInfo {
  version: string;
  portable: boolean;
  admin: boolean;
  dataDir: string;
  hardware: Hardware;
}

export interface Sample {
  cpu: number;
  cores: number[];
  memUsed: number;
  memTotal: number;
  diskRead: number;
  diskWrite: number;
  netRx: number;
  netTx: number;
  gpuName: string | null;
  gpuUtil: number | null;
  gpuTemp: number | null;
  gpuMemUsed: number | null;
  gpuMemTotal: number | null;
  acpiTemp: number | null;
  processes: number;
  intervalMs: number;
  topCpu: ProcessUse[];
  topMem: ProcessUse[];
}

export interface ProcessUse {
  name: string;
  count: number;
  /** Share of the whole CPU, 0 to 100. */
  cpu: number;
  mem: number;
}

export interface UpdateInfo {
  version: string;
  notes: string | null;
  downloadUrl: string;
}

export interface ScanResult {
  id: string;
  safe: boolean;
  minAgeHours: number;
  files: number;
  bytes: number;
  roots: string[];
}

export interface StartupEntry {
  id: string;
  name: string;
  command: string;
  source: "runKey" | "folder" | "task";
  location: string;
  enabled: boolean;
  impact: "low" | "medium" | "high";
}

export interface Benchmark {
  ts: string;
  label: string;
  bootMs: number | null;
  idleRamBytes: number;
  processes: number;
  services: number | null;
  backgroundCpu: number;
  diskLatencyMs: number | null;
  startupItems: number;
}

export interface LogEntry {
  ts: string;
  kind: string;
  target: string;
  message: string;
  /** Shared by the entries of one apply or revert batch. */
  batch?: string;
}

export interface NetEntry {
  ts: string;
  method: string;
  url: string;
  purpose: string;
  result: string;
}

export interface GuardReport {
  reset: string[];
  reapplied: string[];
  failed: [string, string][];
  skippedDanger: string[];
  osChanged: boolean;
}
