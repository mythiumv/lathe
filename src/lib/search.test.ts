import { describe, expect, it } from "vitest";
import { findReset } from "./guard";
import { matches } from "./search";

describe("matches", () => {
  it("finds words in any order", () => {
    expect(matches("Disable Bing search in Start", "start bing")).toBe(true);
    expect(matches("Disable Bing search in Start", "bing taskbar")).toBe(false);
    expect(matches("anything", "  ")).toBe(true);
  });
});

describe("findReset", () => {
  const tweaks = [{ id: "a", group: "plan" }, { id: "b", group: "plan" }, { id: "c" }, { id: "d" }];
  it("skips a power plan that another one replaced", () => {
    expect(findReset(["a", "b", "c", "d"], { a: "notapplied", b: "applied", c: "notapplied", d: "applied" }, tweaks)).toEqual(["c"]);
    expect(findReset(["a"], { a: "notapplied", b: "notapplied" }, tweaks)).toEqual(["a"]);
  });
});
