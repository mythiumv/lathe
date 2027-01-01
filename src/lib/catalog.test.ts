import { describe, expect, it } from "vitest";
import catalog from "../../src-tauri/catalog/catalog.json";
import tweakText from "../locales/en/tweaks.json";

type A = { type: string; vendor?: string; setting?: string; path?: string; name?: string; package?: string; revert?: string; detect?: string | null; set?: { kind: string } | null; default?: unknown };
const tweaks = catalog as unknown as { id: string; group?: string; category: string; risk: string; recommended?: boolean; goals: string[]; actions: A[] }[];

/** What an action writes, so two tweaks never record each other's values as "previous". */
const target = (a: A) =>
  ({ reg: `reg:${a.path}\\${a.name}`, service: `svc:${a.name}`, task: `task:${a.path}`, appx: `appx:${a.package}`, driver: `driver:${a.vendor}:${a.setting}` })[a.type]?.toLowerCase();

describe("catalog", () => {
  it("never lets two tweaks change the same setting", () => {
    // Tweaks in a group are reverted before another one is applied, so they may share settings.
    const owner = new Map<string, string>();
    const clashes: string[] = [];
    for (const t of tweaks)
      for (const a of t.actions) {
        const k = target(a);
        if (!k) continue;
        const o = owner.get(k);
        const who = t.group ?? t.id;
        if (o && o !== who) clashes.push(`${k}: ${o} and ${who}`);
        owner.set(k, who);
      }
    expect(clashes).toEqual([]);
  });

  it("keeps dangerous tweaks in the Danger Zone and out of recommendations and goals", () => {
    const bad = tweaks.filter((t) =>
      (t.category === "danger") !== (t.risk === "dangerous") ||
      (t.recommended && t.risk !== "safe") ||
      (t.goals.length > 0 && (t.risk === "advanced" || t.risk === "dangerous")));
    expect(bad.map((t) => t.id)).toEqual([]);
  });

  it("gives every command a revert and every registry default the same kind as its value", () => {
    const bad = tweaks.flatMap((t) => t.actions.flatMap((a) => {
      if (a.type === "cmd" && !a.revert) return [`${t.id}: no revert`];
      const d = a.default as { kind?: string } | null | undefined;
      if (a.type === "reg" && a.set && d?.kind && d.kind !== a.set.kind) return [`${t.id}: ${a.name} kind`];
      return [];
    }));
    expect(bad).toEqual([]);
  });

  it("has English text for every tweak", () => {
    const text = tweakText as Record<string, string>;
    expect(tweaks.filter((t) => !text[`${t.id}.name`] || !text[`${t.id}.desc`]).map((t) => t.id)).toEqual([]);
  });
});
