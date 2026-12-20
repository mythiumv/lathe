import { describe, expect, it } from "vitest";
import { switchPlan } from "./profiles";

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
