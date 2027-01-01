import type { GuardReport, Tweak, TweakState, UpdateReport } from "./types";

/**
 * Tweaks Lathe recorded that now read as not applied. A power plan that another
 * one of Lathe's replaced does not count: nothing reset it.
 */
export function findReset(recorded: string[], states: Record<string, TweakState>, tweaks: Pick<Tweak, "id" | "group">[]): string[] {
  const groups = new Map(tweaks.map((t) => [t.id, t.group]));
  const active = new Set(recorded.filter((id) => states[id] === "applied").map((id) => groups.get(id)));
  return recorded.filter((id) => states[id] === "notapplied" && !(groups.get(id) && active.has(groups.get(id))));
}

/** What is still different since a Windows update, and what puts it back. The Danger Zone is listed but never put back in bulk. */
export function updatePlan(report: UpdateReport | null, states: Record<string, TweakState>, tweaks: Pick<Tweak, "id" | "risk">[]) {
  const risk = new Map(tweaks.map((t) => [t.id, t.risk]));
  const open = (report?.changes ?? []).filter(({ id, was }) => risk.has(id) && (was ? states[id] === "notapplied" || states[id] === "partial" : states[id] === "applied" || states[id] === "partial"));
  const safe = open.filter((c) => risk.get(c.id) !== "dangerous");
  return { open, apply: safe.filter((c) => c.was).map((c) => c.id), revert: safe.filter((c) => !c.was).map((c) => c.id) };
}

/** i18n key (plural base) and count for the toast after "Check now". */
export function guardMessage(r: GuardReport, mode: "auto" | "ask"): { key: string; count: number } {
  if (mode === "auto" && r.reapplied.length) return { key: "guard.result.auto", count: r.reapplied.length };
  if (r.reset.length) return { key: "guard.result.ask", count: r.reset.length };
  return { key: "guard.result.none", count: 0 };
}
