import { describe, expect, it } from "vitest";
import en from "./en/ui.json";
import de from "./de/ui.json";
import es from "./es/ui.json";
import fr from "./fr/ui.json";

const vars = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join();

describe("locales", () => {
  for (const [name, loc] of Object.entries({ de, es, fr } as Record<string, Record<string, string>>)) {
    it(`${name} covers every English key with the same placeholders`, () => {
      const base = en as Record<string, string>;
      expect(Object.keys(base).filter((k) => !(k in loc))).toEqual([]);
      expect(Object.keys(loc).filter((k) => k in base && vars(loc[k]) !== vars(base[k]))).toEqual([]);
      expect(Object.keys(loc).filter((k) => !(k in base))).toEqual([]);
    });
  }
});
