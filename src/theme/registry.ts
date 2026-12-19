import type { Theme } from "./types";

const files = import.meta.glob<Theme>("../themes/builtin/*.theme.json", { eager: true, import: "default" });

export const BUILTIN_THEMES: Theme[] = Object.values(files).sort((a, b) =>
  a.id === "lathe" ? -1 : b.id === "lathe" ? 1 : a.name.localeCompare(b.name),
);

export const DEFAULT_THEME_ID = "lathe";

export function findTheme(id: string, custom: Theme[]): Theme {
  return custom.find((t) => t.id === id) ?? BUILTIN_THEMES.find((t) => t.id === id) ?? BUILTIN_THEMES[0];
}
