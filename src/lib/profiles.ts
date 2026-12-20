import type { TweakState } from "./types";

/**
 * What switching to a profile changes: apply its tweaks that are not applied,
 * and revert the previous profile's tweaks that the new one does not have.
 * Tweaks that belong to neither profile are left as they are.
 */
export function switchPlan(target: string[], previous: string[] | null, states: Record<string, TweakState>) {
  const on = (id: string) => states[id] === "applied" || states[id] === "partial";
  const keep = new Set(target);
  return {
    apply: target.filter((id) => !on(id) && states[id] !== "unavailable" && id in states),
    revert: (previous ?? []).filter((id) => !keep.has(id) && on(id)),
  };
}
