import type { SiegeReport } from "./types";

export type SiegeGoal = "fps" | "looks";
export interface Advice {
  key: string;
  from: string;
  to: string;
  /** False when it would change little on this PC. */
  pick: boolean;
}

/** What held the last run back. Times within 10% of each other count as balanced. */
export function limit(r: Pick<SiegeReport, "cpuMs" | "gpuMs"> | undefined): "cpu" | "gpu" | "both" | null {
  if (!r) return null;
  if (r.cpuMs > r.gpuMs * 1.1) return "cpu";
  return r.gpuMs > r.cpuMs * 1.1 ? "gpu" : "both";
}

const GRAPHICS = ["Lighting", "Shadow", "Reflection", "AO", "LensEffects", "DOF"];

export function advise(values: Record<string, string>, goal: SiegeGoal, gpuVendors: string[], last?: SiegeReport): Advice[] {
  const out: Advice[] = [];
  const want = (key: string, to: string, pick = true) => {
    const from = values[key];
    if (from !== undefined && Number(from) !== Number(to)) out.push({ key, from, to, pick });
  };
  if (gpuVendors.includes("nvidia")) {
    if (goal === "fps") want("NVReflex", "2");
    else if (Number(values.NVReflex) === 0) want("NVReflex", "1");
  }
  want("VSync", "0");
  // The game ignores a limit under 30. One above the refresh rate may be deliberate.
  const cap = Number(values.FPSLimit);
  if (goal === "fps" && cap >= 30 && cap < Number(values.RefreshRate)) want("FPSLimit", "0");
  // With a preset, the game does not use the values in the file.
  if (goal === "fps" && values.OverallQualityLevelName === "Custom") for (const k of GRAPHICS) want(k, "0", limit(last) !== "cpu");
  return out;
}

/** Change between two runs in percent; null when it is within the usual spread. */
export function change(now: number, before: number): number | null {
  const pct = (now / before - 1) * 100;
  return Math.abs(pct) < 3 ? null : pct;
}

/** Settings that differ between two runs, as [label, before, now]. */
export function differing(now: SiegeReport, before: SiegeReport): [string, string, string][] {
  return Object.entries(now.settings).filter(([k, v]) => k in before.settings && before.settings[k] !== v).map(([k, v]) => [k, before.settings[k], v]);
}
