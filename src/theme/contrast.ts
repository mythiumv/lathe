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

/**
 * WCAG AA checks for the text the UI renders. Faint text and the status
 * colours carry real content at small sizes (counts, labels, risk badges),
 * so they need 4.5:1 on every background they appear on.
 */
export function contrastIssues(t: Theme): ContrastIssue[] {
  const c = t.colors;
  const grounds: [string, string][] = [["background", c.bg], ["sidebar", c.layer], ["surface", c.surface]];
  const texts: [string, string][] = [
    ["text", c.text], ["muted text", c.textMuted], ["faint text", c.textFaint],
    ["success", c.success], ["warning", c.warning], ["danger", c.danger], ["info", c.info],
  ];
  const checks: [string, string, string, number][] = [
    ...texts.flatMap(([n, fg]) => grounds.map(([g, bg]): [string, string, string, number] => [`${n} / ${g}`, fg, bg, 4.5])),
    ["accent label / accent", c.accentText, c.accent, 4.5],
  ];
  return checks
    .map(([pair, fg, bg, min]) => ({ pair, ratio: Math.round(contrast(fg, bg) * 100) / 100, min }))
    .filter((r) => r.ratio < r.min);
}
