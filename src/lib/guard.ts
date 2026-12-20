import type { GuardReport } from "./types";

/** i18n key (plural base) and count for the toast after "Check now". */
export function guardMessage(r: GuardReport, mode: "auto" | "ask"): { key: string; count: number } {
  if (mode === "auto" && r.reapplied.length) return { key: "guard.result.auto", count: r.reapplied.length };
  if (r.reset.length) return { key: "guard.result.ask", count: r.reset.length };
  return { key: "guard.result.none", count: 0 };
}
