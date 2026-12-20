import { describe, expect, it } from "vitest";
import { guardMessage } from "./guard";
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
