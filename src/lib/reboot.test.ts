import { describe, expect, it } from "vitest";
import { strongestReboot } from "./actions";

describe("strongestReboot", () => {
  it("picks the strongest restart a set of tweaks needs", () => {
    expect(strongestReboot([])).toBe("none");
    expect(strongestReboot([{ reboot: "explorer" }, { reboot: "none" }])).toBe("explorer");
    expect(strongestReboot([{ reboot: "reboot" }, { reboot: "signout" }, { reboot: "explorer" }])).toBe("reboot");
  });
});
