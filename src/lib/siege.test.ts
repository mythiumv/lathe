import { describe, expect, it } from "vitest";
import ui from "../locales/en/ui.json";
import { advise, change, differing, limit } from "./siege";

const values = { NVReflex: "0", VSync: "1", FPSLimit: "60", RefreshRate: "169.99", OverallQualityLevelName: "Custom", Shadow: "2", AO: "0", Lighting: "1", Reflection: "1", LensEffects: "1", DOF: "1" };
const run = (cpuMs: number, gpuMs: number, settings = {}) => ({ ts: "", avg: 1, min: 1, max: 1, cpuMs, gpuMs, settings });
const plan = (...a: Parameters<typeof advise>) => Object.fromEntries(advise(...a).map((x) => [x.key, x.to]));

describe("siege", () => {
  it("fits advice to goal and hardware", () => {
    expect(plan(values, "fps", ["nvidia"])).toEqual({ NVReflex: "2", VSync: "0", FPSLimit: "0", Shadow: "0", Lighting: "0", Reflection: "0", LensEffects: "0", DOF: "0" });
    expect(plan(values, "looks", ["nvidia"])).toEqual({ NVReflex: "1", VSync: "0" });
    expect(plan({ ...values, NVReflex: "2" }, "looks", ["nvidia"])).toEqual({ VSync: "0" });
    expect(plan(values, "looks", ["amd"])).toEqual({ VSync: "0" });
    expect(plan({ ...values, FPSLimit: "300" }, "fps", ["amd"]).FPSLimit).toBeUndefined();
  });
  it("leaves graphics alone when a preset is used, and unticked when the processor is the limit", () => {
    expect(plan({ ...values, OverallQualityLevelName: "High" }, "fps", []).Shadow).toBeUndefined();
    const shadow = (r?: ReturnType<typeof run>) => advise(values, "fps", [], r).find((a) => a.key === "Shadow")!.pick;
    expect([shadow(), shadow(run(3.5, 2.6)), shadow(run(2, 4))]).toEqual([true, false, true]);
  });
  it("compares runs", () => {
    expect([limit(undefined), limit(run(3, 2)), limit(run(2, 3)), limit(run(3, 3.1))]).toEqual([null, "cpu", "gpu", "both"]);
    expect(change(102, 100)).toBeNull();
    expect(change(110, 100)).toBeCloseTo(10);
    expect(differing(run(1, 1, { VSync: "Off", LOD: "High", New: "x" }), run(1, 1, { VSync: "On", LOD: "High" }))).toEqual([["VSync", "On", "Off"]]);
  });
  it("has text for every setting it can suggest", () => {
    const text = ui as Record<string, string>;
    for (const { key } of advise(values, "fps", ["nvidia"]).concat({ key: "AO", from: "", to: "", pick: true })) expect(text[`siege.set.${key}`] && text[`siege.why.${key}`], key).toBeTruthy();
  });
});
