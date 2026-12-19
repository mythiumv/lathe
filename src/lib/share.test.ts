import { describe, expect, it } from "vitest";
import { decode, encode, makePreset, parsePreset } from "./share";
import type { Tweak } from "./types";

const tw = (id: string, risk: Tweak["risk"], osOk = true): Tweak =>
  ({ id, risk, osOk, hwOk: true, category: "privacy", actions: [], goals: [], tags: [], recommended: false } as unknown as Tweak);

describe("share codes", () => {
  it("round-trips a preset", async () => {
    const p = makePreset("x", ["b", "a"]);
    const code = await encode("preset", p);
    expect(code.startsWith("LATHE-P1:")).toBe(true);
    expect(await decode(code)).toEqual({ kind: "preset", value: p });
  });
  it("rejects foreign codes", async () => {
    await expect(decode("hello")).rejects.toThrow();
  });
});

describe("preset import", () => {
  const catalog = [tw("safe.one", "safe"), tw("danger.x", "dangerous"), tw("old.one", "safe", false)];
  it("strips Danger Zone and unknown tweaks and ignores commands", () => {
    const r = parsePreset({ kind: "lathe-preset", name: "n", tweaks: ["safe.one", "danger.x", "old.one", "missing", { id: "safe.one" }], script: "rm -rf" }, catalog);
    expect(r.ids).toEqual(["safe.one"]);
    expect(r.stripped).toBe(1);
    expect(r.unknown).toBe(2);
  });
  it("rejects non-presets", () => {
    expect(() => parsePreset({ tweaks: "x" }, catalog)).toThrow();
  });
});
