import { describe, expect, it } from "vitest";
import { selectionActions } from "./apps";

describe("selectionActions", () => {
  it("splits the selection by installed state", () => {
    expect(selectionActions(["a", "b", "c"], ["b", "x"])).toEqual({ install: ["a", "c"], update: ["b"], uninstall: ["b"] });
  });
  it("is empty for an empty selection", () => {
    expect(selectionActions([], ["a"])).toEqual({ install: [], update: [], uninstall: [] });
  });
});
