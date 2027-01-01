import { describe, expect, it } from "vitest";
import { guardMessage, updatePlan } from "./guard";
import type { GuardReport } from "./types";

const base: GuardReport = { reset: [], reapplied: [], failed: [], skippedDanger: [], osChanged: false };

describe("guardMessage", () => {
  it("none when nothing was reset", () => {
    expect(guardMessage(base, "auto")).toEqual({ key: "guard.result.none", count: 0 });
  });
  it("auto counts re-applied tweaks", () => {
    expect(guardMessage({ ...base, reset: ["a", "b"], reapplied: ["a", "b"] }, "auto")).toEqual({ key: "guard.result.auto", count: 2 });
  });
  it("ask counts reset tweaks", () => {
    expect(guardMessage({ ...base, reset: ["a", "b", "c"] }, "ask")).toEqual({ key: "guard.result.ask", count: 3 });
  });
  it("auto with nothing re-applied (danger only) falls back to ask", () => {
    expect(guardMessage({ ...base, reset: ["d"], skippedDanger: ["d"] }, "auto")).toEqual({ key: "guard.result.ask", count: 1 });
  });
});

describe("updatePlan", () => {
  const tweaks = (["a", "b", "c"] as const).map((id) => ({ id, risk: "safe" as const }));
  const report = { from: "1", to: "2", changes: [{ id: "a", was: true }, { id: "b", was: false }, { id: "c", was: true }, { id: "d", was: true }, { id: "gone", was: true }] };
  it("puts back what is still different, except in the Danger Zone", () => {
    const states = { a: "notapplied", b: "applied", c: "applied", d: "notapplied" } as const;
    expect(updatePlan(report, states, [...tweaks, { id: "d", risk: "dangerous" }])).toEqual({ open: [report.changes[0], report.changes[1], report.changes[3]], apply: ["a"], revert: ["b"] });
    expect(updatePlan(null, states, tweaks).open).toEqual([]);
  });
});
