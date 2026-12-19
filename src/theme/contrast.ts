const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

import type { Theme } from "./types";

export interface ContrastIssue {
  pair: string;
  ratio: number;
  min: number;
}

/** WCAG checks for the text pairs the UI actually renders. */
export function contrastIssues(t: Theme): ContrastIssue[] {
  const c = t.colors;
  const checks: [string, string, string, number][] = [
    ["text / background", c.text, c.bg, 4.5],
    ["text / surface", c.text, c.surface, 4.5],
    ["muted text / surface", c.textMuted, c.surface, 4.5],
    ["muted text / background", c.textMuted, c.bg, 4.5],
    ["faint text / surface", c.textFaint, c.surface, 3],
    ["accent label / accent", c.accentText, c.accent, 4.5],
    ["danger / surface", c.danger, c.surface, 3],
  ];
  return checks
    .map(([pair, fg, bg, min]) => ({ pair, ratio: Math.round(contrast(fg, bg) * 100) / 100, min }))
    .filter((r) => r.ratio < r.min);
}
