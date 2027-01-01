import { describe, expect, it } from "vitest";
import { liveCount, pickGame, switchPlan } from "./profiles";

describe("switchPlan", () => {
  const states = { a: "applied", b: "notapplied", c: "applied", d: "applied", e: "unavailable" } as const;
  it("applies what the profile is missing and reverts only the previous profile's extras", () => {
    // d is applied but in neither profile: left alone. e cannot apply here. z is unknown.
    expect(switchPlan(["a", "b", "e", "z"], ["a", "c"], states)).toEqual({ apply: ["b"], revert: ["c"], installApps: [] });
  });
  it("only applies when there is no previous profile", () => {
    expect(switchPlan(["b"], null, states)).toEqual({ apply: ["b"], revert: [], installApps: [] });
  });
  it("installs only the profile's apps that are missing, never uninstalls", () => {
    const plan = switchPlan(["b"], null, states, ["Git.Git", "Other.App"], ["Git.Git", "Mozilla.Firefox"]);
    expect(plan.installApps).toEqual(["Mozilla.Firefox"]);
  });
  it("gives no apps for profiles without apps", () => {
    expect(switchPlan(["b"], null, states, ["Git.Git"]).installApps).toEqual([]);
  });
});

describe("games", () => {
  const profiles = [{ id: "1", name: "Gaming", ids: [], games: ["RainbowSix.exe"] }, { id: "2", name: "Work", ids: [] }];
  it("keeps the file name and finds the profile that has the game", () => {
    expect(pickGame("D:\\Steam\\Siege\\rainbowsix.exe", profiles, "2")).toEqual({ game: "rainbowsix.exe", taken: profiles[0] });
    expect(pickGame("D:\\Steam\\Siege\\RainbowSix.exe", profiles, "1").taken).toBeUndefined();
  });
  it("counts the tweaks that switch with a game", () => {
    expect(liveCount(["a", "b", "gone"], [{ id: "a", live: true }, { id: "b", live: false }, { id: "c", live: true }])).toBe(1);
  });
});
