import { describe, expect, it } from "vitest";
import catalog from "../../src-tauri/catalog/catalog.json";
import { recommend } from "../pages/Wizard";
import { defaultPlan, ultraRecord } from "./ultra";
import type { Tweak, TweakState } from "./types";

const tweaks = [{ id: "a" }, { id: "b" }, { id: "mine" }, { id: "fast", group: "plan" }, { id: "amd", group: "plan" }];
const states = (...on: string[]) => Object.fromEntries(tweaks.map((t) => [t.id, on.includes(t.id) ? "applied" : "notapplied"])) as Record<string, TweakState>;

describe("ultra and default", () => {
  it("undoes only what Ultra changed", () => {
    const r = ultraRecord(["a", "b"], null, tweaks, states("mine"), ["mine"]);
    expect(defaultPlan(r, tweaks, states("a", "b", "mine"))).toEqual({ apply: [], revert: ["a", "b"] });
    // b was reverted by hand since.
    expect(defaultPlan(r, tweaks, states("a", "mine"))).toEqual({ apply: [], revert: ["a"] });
    expect(defaultPlan(null, tweaks, states("a"))).toEqual({ apply: [], revert: [] });
  });

  it("brings back the power plan Ultra replaced, unless the plan was changed since", () => {
    const r = ultraRecord(["fast"], null, tweaks, states("amd"), ["amd"]);
    expect(r).toEqual({ ids: ["fast"], replaced: ["amd"] });
    expect(defaultPlan(r, tweaks, states("fast"))).toEqual({ apply: ["amd"], revert: ["fast"] });
    expect(defaultPlan(r, tweaks, states())).toEqual({ apply: [], revert: [] });
    // A plan set outside Lathe comes back through the recorded value instead.
    expect(ultraRecord(["fast"], null, tweaks, states("amd"), []).replaced).toEqual([]);
  });

  it("adds a second run to the first", () => {
    const first = ultraRecord(["a", "fast"], null, tweaks, states("amd"), ["amd"]);
    expect(ultraRecord(["b"], first, tweaks, states("a", "fast"), ["a", "fast"])).toEqual({ ids: ["a", "fast", "b"], replaced: ["amd"] });
  });
});

describe("Ultra picks", () => {
  const pc = (chassis: string) => (catalog as unknown as Tweak[]).map((t) => ({ ...t, osOk: t.os.win11, hwOk: !t.hw?.chassis || t.hw.chassis === chassis }));
  const off = Object.fromEntries((catalog as unknown as Tweak[]).map((t) => [t.id, "notapplied"]));
  const plans = (chassis: string, states = off) => recommend(pc(chassis), states, "ultra").filter((t) => t.group === "powerPlan").map((t) => t.id);

  const picks = (goal: Parameters<typeof recommend>[2], chassis = "desktop") => recommend(pc(chassis), off, goal).map((t) => t.id);

  it("gives every other goal picks that match its promise", () => {
    expect(picks("competitive")).toEqual(expect.arrayContaining(["gaming.game_dvr", "gaming.mouse_acceleration", "power.ultimate_plan"]));
    expect(picks("competitive")).not.toContain("power.high_performance_plan");
    expect(picks("streaming")).toContain("notify.all_toasts");
    expect(picks("streaming")).not.toContain("gaming.game_dvr");
    expect(picks("battery", "laptop")).toContain("hw.laptop_battery_saver");
    expect(picks("battery", "laptop").filter((id) => id.endsWith("_plan"))).toEqual([]);
  });

  it("picks one power plan that fits the PC", () => {
    expect(plans("desktop")).toEqual(["power.ultimate_plan"]);
    expect(plans("laptop")).toEqual(["power.high_performance_plan"]);
    expect(plans("desktop", { ...off, "power.ultimate_plan": "applied" })).toEqual([]);
  });

  it("never edits the active power plan's settings, which would be undone on the wrong plan", () => {
    const bad = recommend(pc("desktop"), off, "ultra").filter((t) => t.actions.some((a) => a.type === "cmd" && a.apply.includes("scheme_current")));
    expect(bad.map((t) => t.id)).toEqual([]);
  });
});
