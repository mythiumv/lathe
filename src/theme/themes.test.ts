import { describe, expect, it } from "vitest";
import { contrastIssues } from "./contrast";
import { validateTheme } from "./schema";

import { BUILTIN_THEMES as themes } from "./registry";

describe("built-in themes", () => {
  it("ships at least 30 themes with unique ids", () => {
    expect(themes.length).toBeGreaterThanOrEqual(30);
    expect(new Set(themes.map((t) => t.id)).size).toBe(themes.length);
  });
  it.each(themes)("$id passes schema and contrast checks", (t) => {
    const { errors } = validateTheme(t);
    expect(errors).toEqual([]);
    expect(contrastIssues(t)).toEqual([]);
  });
});

describe("theme validation", () => {
  const base = themes[0];
  it("rejects CSS injection in colours", () => {
    const bad = { ...base, colors: { ...base.colors, bg: "red; background:url(http://x)" } };
    expect(validateTheme(bad).theme).toBeUndefined();
  });
  it("rejects remote images", () => {
    expect(validateTheme({ ...base, image: "https://example.com/a.png" }).theme).toBeUndefined();
  });
  it("gives themes without a layout style the classic layout", () => {
    const { shell: _, ...oldLayout } = base.layout;
    expect(validateTheme({ ...base, layout: oldLayout }).theme?.layout.shell).toBe("classic");
  });
  it("rejects an unknown layout style", () => {
    expect(validateTheme({ ...base, layout: { ...base.layout, shell: "sideways" } }).theme).toBeUndefined();
  });
  it("drops unknown keys", () => {
    const { theme } = validateTheme({ ...base, css: "body{display:none}" });
    expect(theme && "css" in theme).toBe(false);
  });
});

const galleryThemes = Object.values(import.meta.glob("../../gallery/themes/*.theme.json", { eager: true, import: "default" }));

describe("gallery themes", () => {
  it.each(galleryThemes)("passes schema and contrast checks", (t) => {
    const { theme, errors } = validateTheme(t);
    expect(errors).toEqual([]);
    expect(contrastIssues(theme!)).toEqual([]);
  });
});
