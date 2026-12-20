import { describe, expect, it } from "vitest";
import { batches, rollbackPlan } from "./history";
import type { LogEntry } from "./types";

const e = (batch: string, kind: string, target: string): LogEntry => ({ ts: batch, kind, target, message: "", batch });

describe("history", () => {
  // Newest first, as the activity log returns it.
  const log = [e("3", "revert", "a"), e("3", "apply", "c"), e("2", "apply", "b"), e("2", "error", "x"), e("1", "apply", "a"), { ts: "0", kind: "danger", target: "danger-zone", message: "" }];

  it("groups entries by batch, newest first, and skips untagged entries", () => {
    const list = batches(log);
    expect(list.map((b) => b.id)).toEqual(["3", "2", "1"]);
    expect(list[0]).toMatchObject({ applied: ["c"], reverted: ["a"] });
    expect(list[1].failed).toEqual(["x"]);
  });

  it("returns each tweak to how it was before the chosen batch", () => {
    const list = batches(log);
    // State now: a reverted in batch 3, b and c applied.
    const states = { a: "notapplied", b: "applied", c: "applied" } as const;
    expect(rollbackPlan(list, 0, states)).toEqual({ apply: ["a"], revert: ["c"] });
    expect(rollbackPlan(list, 1, states)).toEqual({ apply: ["a"], revert: ["b", "c"] });
    // Before batch 1, a was not applied: nothing to do for it.
    expect(rollbackPlan(list, 2, states)).toEqual({ apply: [], revert: ["b", "c"] });
  });
});
