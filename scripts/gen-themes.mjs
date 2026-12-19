// Generates src/themes/builtin/*.theme.json from compact palettes. Muted and
// faint text, and the status colours used as text, are nudged toward the main
// text colour until they meet WCAG AA (4.5:1) on the background, sidebar and
// card surfaces, so every built-in theme passes the contrast test.
import { writeFileSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
const lum = (h) => {
  const [r, g, b] = hex(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const ensure = (fg, bgs, target, toward) => {
  let c = fg;
  for (let i = 0; i < 40 && bgs.some((b) => ratio(c, b) < target); i++) c = mix(c, toward, 0.08);
  return c;
};
const onAccent = (accent) => (ratio("#ffffff", accent) >= ratio("#0b0d12", accent) ? "#ffffff" : "#0b0d12");

const MOTION = {
  calm: { stiffness: 320, damping: 34, mass: 1, durationScale: 1, stagger: 0.02, transition: "fade", reducedMotion: "system", parallax: false },
  slide: { stiffness: 380, damping: 36, mass: 0.9, durationScale: 1, stagger: 0.025, transition: "slide", reducedMotion: "system", parallax: false },
  snappy: { stiffness: 600, damping: 42, mass: 0.7, durationScale: 0.7, stagger: 0.015, transition: "scale", reducedMotion: "system", parallax: false },
  fluid: { stiffness: 210, damping: 22, mass: 0.9, durationScale: 1.15, stagger: 0.045, transition: "morph", reducedMotion: "system", parallax: true },
  minimal: { stiffness: 500, damping: 50, mass: 1, durationScale: 0.6, stagger: 0, transition: "fade", reducedMotion: "system", parallax: false },
};

function theme(p) {
  const dark = p.mode === "dark";
  const surface = p.surface;
  const text = p.text;
  const bgs = [p.bg, p.layer, surface];
  const accent = p.accent;
  const c = {
    bg: p.bg,
    layer: p.layer,
    surface,
    surfaceHover: p.hover ?? mix(surface, text, dark ? 0.06 : 0.05),
    border: p.border,
    borderStrong: p.borderStrong ?? mix(p.border, text, 0.25),
    text: ensure(text, bgs, 7, dark ? "#ffffff" : "#000000"),
    textMuted: ensure(p.muted, bgs, 4.6, text),
    textFaint: ensure(p.faint ?? mix(p.muted, surface, 0.35), bgs, 4.6, text),
    accent,
    accentText: p.accentText ?? onAccent(accent),
    accentSoft: p.accentSoft ?? mix(surface, accent, dark ? 0.18 : 0.14),
    success: ensure(p.success, bgs, 4.6, text),
    warning: ensure(p.warning, bgs, 4.6, text),
    danger: ensure(p.danger, bgs, 4.6, text),
    info: ensure(p.info ?? accent, bgs, 4.6, text),
    focus: p.focus ?? accent,
  };
  return {
    schema: 1,
    id: p.id,
    name: p.name,
    mode: p.mode,
    colors: c,
    radius: p.radius ?? { sm: 6, md: 10, lg: 14, xl: 20 },
    density: p.density ?? "comfortable",
    font: { family: p.font ?? "manrope", scale: p.scale ?? 1 },
    blur: p.blur ?? 0,
    transparency: p.transparency ?? 1,
    shadow: p.shadow ?? (dark ? "deep" : "soft"),
    iconStroke: p.iconStroke ?? 1.75,
    backdrop: p.backdrop ?? "none",
    layout: { sidebar: "left", sidebarWidth: p.sidebarWidth ?? 248 },
    motion: { ...MOTION[p.motion ?? "calm"] },
  };
}

const okabe = { success: "#009E73", warning: "#E69F00", danger: "#D55E00", info: "#56B4E9" };

const P = [
  { id: "lathe", name: "Lathe", mode: "dark", bg: "#0F131B", layer: "#141923", surface: "#1A202C", border: "#2A3242", text: "#E6EAF2", muted: "#9AA5B8", accent: "#7FE0C4", success: "#6FD39A", warning: "#F2C063", danger: "#F27A7A", info: "#4AA8FF", motion: "slide" },
  { id: "lathe-light", name: "Lathe Light", mode: "light", bg: "#EEF1F5", layer: "#F5F7FA", surface: "#FFFFFF", border: "#D9DEE7", text: "#121722", muted: "#566074", accent: "#127A62", success: "#17834F", warning: "#9A6200", danger: "#C23B3B", info: "#1F6FC5", motion: "slide" },
  { id: "fluid", name: "Fluid", mode: "light", bg: "#E9ECFB", layer: "#F2F3FD", surface: "#FFFFFF", border: "#DCDFF5", text: "#1A1C33", muted: "#585D85", accent: "#5B5BF0", success: "#1F9D6B", warning: "#B26A00", danger: "#D8435B", info: "#2B7BE4", font: "nunito", radius: { sm: 12, md: 18, lg: 26, xl: 34 }, blur: 24, transparency: 0.82, shadow: "soft", motion: "fluid", iconStroke: 2 },
  { id: "fluid-night", name: "Fluid Night", mode: "dark", bg: "#0E0F1E", layer: "#15162B", surface: "#1C1D38", border: "#2C2E52", text: "#ECEDFF", muted: "#A3A6D6", accent: "#8E8CFF", success: "#5ED3A0", warning: "#F4C26B", danger: "#FF7A93", info: "#6FB2FF", font: "nunito", radius: { sm: 12, md: 18, lg: 26, xl: 34 }, blur: 28, transparency: 0.78, shadow: "glow", motion: "fluid", iconStroke: 2 },
  { id: "amoled", name: "AMOLED Black", mode: "dark", bg: "#000000", layer: "#000000", surface: "#0A0A0A", border: "#222222", text: "#F2F2F2", muted: "#A0A0A0", accent: "#4FC3F7", success: "#66BB6A", warning: "#FFCA28", danger: "#EF5350", shadow: "none", motion: "minimal" },
  { id: "high-contrast-dark", name: "High Contrast Dark", mode: "dark", bg: "#000000", layer: "#000000", surface: "#000000", border: "#FFFFFF", borderStrong: "#FFFFFF", text: "#FFFFFF", muted: "#FFFFFF", faint: "#E0E0E0", accent: "#FFE500", success: "#3FFF5A", warning: "#FFB000", danger: "#FF5C5C", focus: "#00E5FF", shadow: "none", motion: "minimal", iconStroke: 2.25, radius: { sm: 2, md: 4, lg: 6, xl: 8 } },
  { id: "high-contrast-light", name: "High Contrast Light", mode: "light", bg: "#FFFFFF", layer: "#FFFFFF", surface: "#FFFFFF", border: "#000000", borderStrong: "#000000", text: "#000000", muted: "#000000", faint: "#1F1F1F", accent: "#00009C", success: "#005A00", warning: "#7A4B00", danger: "#A00000", focus: "#C000C0", shadow: "none", motion: "minimal", iconStroke: 2.25, radius: { sm: 2, md: 4, lg: 6, xl: 8 } },
  { id: "colorblind-dark", name: "Colorblind Safe Dark", mode: "dark", bg: "#10141A", layer: "#151A21", surface: "#1B2129", border: "#2E3641", text: "#EEF2F6", muted: "#A6B0BC", accent: "#56B4E9", ...okabe, info: "#56B4E9" },
  { id: "colorblind-light", name: "Colorblind Safe Light", mode: "light", bg: "#F1F3F5", layer: "#F7F8FA", surface: "#FFFFFF", border: "#D6DBE1", text: "#11161C", muted: "#4F5966", accent: "#0072B2", success: "#007A5A", warning: "#9A6A00", danger: "#B34700", info: "#0072B2" },
  { id: "nord", name: "Nord", mode: "dark", bg: "#2E3440", layer: "#323844", surface: "#3B4252", border: "#4C566A", text: "#ECEFF4", muted: "#C0C8D6", accent: "#88C0D0", success: "#A3BE8C", warning: "#EBCB8B", danger: "#BF616A", info: "#81A1C1" },
  { id: "dracula", name: "Dracula", mode: "dark", bg: "#21222C", layer: "#252631", surface: "#282A36", border: "#44475A", text: "#F8F8F2", muted: "#B4B9D6", accent: "#BD93F9", success: "#50FA7B", warning: "#F1FA8C", danger: "#FF5555", info: "#8BE9FD" },
  { id: "catppuccin-mocha", name: "Catppuccin Mocha", mode: "dark", bg: "#11111B", layer: "#181825", surface: "#1E1E2E", border: "#313244", text: "#CDD6F4", muted: "#A6ADC8", accent: "#CBA6F7", success: "#A6E3A1", warning: "#F9E2AF", danger: "#F38BA8", info: "#89B4FA", radius: { sm: 8, md: 12, lg: 16, xl: 22 } },
  { id: "catppuccin-macchiato", name: "Catppuccin Macchiato", mode: "dark", bg: "#181926", layer: "#1E2030", surface: "#24273A", border: "#363A4F", text: "#CAD3F5", muted: "#A5ADCB", accent: "#8AADF4", success: "#A6DA95", warning: "#EED49F", danger: "#ED8796", info: "#7DC4E4", radius: { sm: 8, md: 12, lg: 16, xl: 22 } },
  { id: "catppuccin-frappe", name: "Catppuccin Frappé", mode: "dark", bg: "#232634", layer: "#292C3C", surface: "#303446", border: "#414559", text: "#C6D0F5", muted: "#A5ADCE", accent: "#F4B8E4", success: "#A6D189", warning: "#E5C890", danger: "#E78284", info: "#8CAAEE", radius: { sm: 8, md: 12, lg: 16, xl: 22 } },
  { id: "catppuccin-latte", name: "Catppuccin Latte", mode: "light", bg: "#DCE0E8", layer: "#E6E9EF", surface: "#EFF1F5", border: "#CCD0DA", text: "#4C4F69", muted: "#5C5F77", accent: "#8839EF", success: "#40A02B", warning: "#DF8E1D", danger: "#D20F39", info: "#1E66F5", radius: { sm: 8, md: 12, lg: 16, xl: 22 } },
  { id: "tokyo-night", name: "Tokyo Night", mode: "dark", bg: "#16161E", layer: "#1A1B26", surface: "#1F2335", border: "#292E42", text: "#C0CAF5", muted: "#9AA5CE", accent: "#7AA2F7", success: "#9ECE6A", warning: "#E0AF68", danger: "#F7768E", info: "#7DCFFF" },
  { id: "tokyo-storm", name: "Tokyo Night Storm", mode: "dark", bg: "#1F2335", layer: "#222639", surface: "#24283B", border: "#3B4261", text: "#C0CAF5", muted: "#A9B1D6", accent: "#BB9AF7", success: "#9ECE6A", warning: "#E0AF68", danger: "#F7768E", info: "#7DCFFF" },
  { id: "gruvbox-dark", name: "Gruvbox Dark", mode: "dark", bg: "#1D2021", layer: "#232627", surface: "#282828", border: "#3C3836", text: "#EBDBB2", muted: "#BDAE93", accent: "#FABD2F", success: "#B8BB26", warning: "#FE8019", danger: "#FB4934", info: "#83A598", radius: { sm: 4, md: 6, lg: 8, xl: 12 } },
  { id: "gruvbox-light", name: "Gruvbox Light", mode: "light", bg: "#F2E5BC", layer: "#F6EBC8", surface: "#FBF1C7", border: "#D5C4A1", text: "#3C3836", muted: "#504945", accent: "#AF3A03", success: "#79740E", warning: "#B57614", danger: "#9D0006", info: "#076678", radius: { sm: 4, md: 6, lg: 8, xl: 12 } },
  { id: "rose-pine", name: "Rosé Pine", mode: "dark", bg: "#191724", layer: "#1C1A2B", surface: "#1F1D2E", border: "#26233A", text: "#E0DEF4", muted: "#908CAA", accent: "#EBBCBA", success: "#9CCFD8", warning: "#F6C177", danger: "#EB6F92", info: "#C4A7E7" },
  { id: "rose-pine-moon", name: "Rosé Pine Moon", mode: "dark", bg: "#232136", layer: "#26233D", surface: "#2A273F", border: "#393552", text: "#E0DEF4", muted: "#908CAA", accent: "#C4A7E7", success: "#9CCFD8", warning: "#F6C177", danger: "#EB6F92", info: "#3E8FB0" },
  { id: "rose-pine-dawn", name: "Rosé Pine Dawn", mode: "light", bg: "#F2E9E1", layer: "#F7F0E8", surface: "#FFFAF3", border: "#DFDAD9", text: "#575279", muted: "#6E6A86", accent: "#907AA9", success: "#286983", warning: "#B47A28", danger: "#B4637A", info: "#56949F" },
  { id: "solarized-dark", name: "Solarized Dark", mode: "dark", bg: "#002B36", layer: "#032F3B", surface: "#073642", border: "#174652", text: "#EEE8D5", muted: "#93A1A1", accent: "#2AA198", success: "#859900", warning: "#B58900", danger: "#DC322F", info: "#268BD2" },
  { id: "solarized-light", name: "Solarized Light", mode: "light", bg: "#EEE8D5", layer: "#F5EFDC", surface: "#FDF6E3", border: "#DDD6C1", text: "#073642", muted: "#586E75", accent: "#268BD2", success: "#738A05", warning: "#A57705", danger: "#C9302C", info: "#2AA198" },
  { id: "everforest", name: "Everforest", mode: "dark", bg: "#232A2E", layer: "#272E33", surface: "#2D353B", border: "#3D484D", text: "#D3C6AA", muted: "#A7B0A0", accent: "#A7C080", success: "#83C092", warning: "#DBBC7F", danger: "#E67E80", info: "#7FBBB3" },
  { id: "kanagawa", name: "Kanagawa", mode: "dark", bg: "#16161D", layer: "#1A1A22", surface: "#1F1F28", border: "#2A2A37", text: "#DCD7BA", muted: "#A6A69C", accent: "#7E9CD8", success: "#98BB6C", warning: "#E6C384", danger: "#E46876", info: "#7FB4CA" },
  { id: "ayu-mirage", name: "Ayu Mirage", mode: "dark", bg: "#1C212B", layer: "#1F2430", surface: "#242936", border: "#33415E", text: "#CCCAC2", muted: "#9DA5B4", accent: "#FFCC66", success: "#87D96C", warning: "#FFA659", danger: "#F28779", info: "#5CCFE6" },
  { id: "mica", name: "Mica", mode: "dark", bg: "#202020", layer: "#272727", surface: "#2D2D2D", border: "#3A3A3A", text: "#FFFFFF", muted: "#C5C5C5", accent: "#60CDFF", success: "#6CCB5F", warning: "#FCE100", danger: "#FF99A4", backdrop: "mica", transparency: 0.55, radius: { sm: 4, md: 8, lg: 8, xl: 12 }, motion: "snappy" },
  { id: "frosted-glass", name: "Frosted Glass", mode: "light", bg: "#DDE6EE", layer: "#E8EEF3", surface: "#F7FAFC", border: "#C9D5E0", text: "#0E1A26", muted: "#4B5B6B", accent: "#0F7BB8", success: "#1E8A54", warning: "#9A6500", danger: "#C0392B", backdrop: "acrylic", transparency: 0.6, blur: 30, radius: { sm: 10, md: 14, lg: 20, xl: 28 } },
  { id: "neon", name: "Neon Circuit", mode: "dark", bg: "#0A0618", layer: "#100A24", surface: "#160F31", border: "#3A1F6B", text: "#F4ECFF", muted: "#B9A6E6", accent: "#FF2E97", success: "#2CF6B3", warning: "#FFE14D", danger: "#FF4D6D", info: "#21D4FD", shadow: "glow", radius: { sm: 2, md: 6, lg: 10, xl: 14 }, motion: "snappy" },
  { id: "pastel", name: "Pastel", mode: "light", bg: "#F6EEF6", layer: "#FAF4FA", surface: "#FFFFFF", border: "#EADBEA", text: "#2D2433", muted: "#6A5A72", accent: "#B06AB3", success: "#3E9A73", warning: "#A86A00", danger: "#C94F6D", info: "#4D8FCC", font: "nunito", radius: { sm: 10, md: 16, lg: 22, xl: 28 }, motion: "fluid" },
  { id: "terminal", name: "Terminal Green", mode: "dark", bg: "#020A04", layer: "#041007", surface: "#06150A", border: "#0F3A1A", text: "#7CFF9B", muted: "#4FCB6E", accent: "#39FF6A", accentText: "#001A07", success: "#39FF6A", warning: "#E3FF39", danger: "#FF5F56", info: "#39E5FF", font: "mono", radius: { sm: 0, md: 0, lg: 2, xl: 2 }, shadow: "none", density: "compact", motion: "minimal" },
  { id: "paper", name: "Paper", mode: "light", bg: "#F3F3F1", layer: "#F8F8F6", surface: "#FFFFFF", border: "#E2E2DE", text: "#1C1C1A", muted: "#5D5D57", accent: "#2B4C7E", success: "#2E7D4F", warning: "#8A6100", danger: "#B03A2E", font: "serif", shadow: "none", radius: { sm: 2, md: 4, lg: 6, xl: 8 }, motion: "minimal" },
];

const dir = new URL("../src/themes/builtin/", import.meta.url);
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) unlinkSync(new URL(f, dir));
for (const p of P) writeFileSync(new URL(`${p.id}.theme.json`, dir), JSON.stringify(theme(p), null, 2) + "\n");
console.log(`themes: ${P.length}`);
