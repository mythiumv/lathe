import type { Theme } from "./types";

const FONT_STACK: Record<Theme["font"]["family"], string> = {
  manrope: '"Manrope Variable", "Manrope", system-ui, sans-serif',
  nunito: '"Nunito Variable", "Nunito", system-ui, sans-serif',
  roboto: '"Roboto Variable", "Roboto", system-ui, sans-serif',
  serif: '"Source Serif 4 Variable", Georgia, serif',
  mono: '"JetBrains Mono Variable", ui-monospace, monospace',
  system: "system-ui, sans-serif",
};

const SHADOWS: Record<Theme["shadow"], [string, string]> = {
  none: ["none", "none"],
  soft: ["0 1px 2px rgb(16 24 40 / 0.06), 0 1px 3px rgb(16 24 40 / 0.08)", "0 12px 32px -8px rgb(16 24 40 / 0.18)"],
  deep: ["0 1px 2px rgb(0 0 0 / 0.35)", "0 18px 48px -12px rgb(0 0 0 / 0.6)"],
  // Material's classic two-layer "paper" shadow (z-depth 1 and 3).
  paper: ["0 1px 3px rgb(0 0 0 / 0.12), 0 1px 2px rgb(0 0 0 / 0.24)", "0 10px 20px rgb(0 0 0 / 0.19), 0 6px 6px rgb(0 0 0 / 0.23)"],
  glow: ["0 0 0 1px color-mix(in srgb, var(--c-accent) 25%, transparent)", "0 0 40px -6px color-mix(in srgb, var(--c-accent) 45%, transparent)"],
};

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** Map theme tokens onto CSS custom properties on <html>. */
export function applyTheme(t: Theme, root: HTMLElement = document.documentElement) {
  const s = root.style;
  for (const [k, v] of Object.entries(t.colors)) s.setProperty(`--c-${kebab(k)}`, v);
  for (const [k, v] of Object.entries(t.radius)) s.setProperty(`--r-${k}`, `${v}px`);
  s.setProperty("--space", t.density === "compact" ? "0.8" : "1");
  s.setProperty("--font", FONT_STACK[t.font.family]);
  s.setProperty("--font-scale", String(t.font.scale));
  s.setProperty("--blur", `${t.blur}px`);
  // With a Mica/Acrylic backdrop the window shows through translucent layers.
  const alpha = t.backdrop === "none" ? 1 : t.transparency;
  s.setProperty("--alpha", String(alpha));
  s.setProperty("--surface-alpha", String(t.transparency));
  s.setProperty("--shadow-1", SHADOWS[t.shadow][0]);
  s.setProperty("--shadow-2", SHADOWS[t.shadow][1]);
  s.setProperty("--sidebar-w", `${t.layout.sidebarWidth}px`);
  s.setProperty("--icon-stroke", String(t.iconStroke));
  s.setProperty("--bg-image", t.image ? `url("${t.image}")` : "none");
  root.dataset.mode = t.mode;
  root.dataset.backdrop = t.backdrop;
  root.style.colorScheme = t.mode;
}
