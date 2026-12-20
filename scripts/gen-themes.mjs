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
    layout: { sidebar: p.sidebar ?? "left", sidebarWidth: p.sidebarWidth ?? 248, shell: p.shell ?? "classic" },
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
  { id: "one-dark", name: "One Dark", mode: "dark", bg: "#21252B", layer: "#252931", surface: "#282C34", border: "#3A3F4B", text: "#DCDFE4", muted: "#A0A7B4", accent: "#61AFEF", success: "#98C379", warning: "#E5C07B", danger: "#E06C75", info: "#56B6C2" },
  { id: "deep-ocean", name: "Deep Ocean", mode: "dark", bg: "#0B1622", layer: "#0F1C2B", surface: "#132336", border: "#1F3550", text: "#E3EEF9", muted: "#93AECB", accent: "#3DD6F5", success: "#4FD1A5", warning: "#F5C45A", danger: "#FF7B7B", info: "#6AA8FF", radius: { sm: 8, md: 12, lg: 16, xl: 22 }, motion: "fluid" },
  { id: "ember", name: "Ember", mode: "dark", bg: "#16110F", layer: "#1C1613", surface: "#231B17", border: "#3A2C25", text: "#F5E9E2", muted: "#C2AA9C", accent: "#FF8A3D", success: "#8CCB6E", warning: "#F7C04A", danger: "#FF6464", info: "#E8A27C", shadow: "glow" },
  { id: "slate", name: "Slate", mode: "dark", bg: "#16181C", layer: "#1B1E23", surface: "#20242A", border: "#30353D", text: "#E8EAED", muted: "#A3A9B3", accent: "#9AA9FF", success: "#7BCB91", warning: "#E8C170", danger: "#F08A8A", info: "#7DB7F0", radius: { sm: 4, md: 8, lg: 10, xl: 14 }, motion: "snappy" },
  { id: "midnight-violet", name: "Midnight Violet", mode: "dark", bg: "#120E1C", layer: "#171224", surface: "#1D172D", border: "#2F2647", text: "#EEE8FA", muted: "#AFA2CC", accent: "#B48CFF", success: "#6FD6A8", warning: "#F2C46D", danger: "#FF7EA0", info: "#7FB2FF", radius: { sm: 10, md: 14, lg: 20, xl: 26 }, shadow: "glow", motion: "fluid" },
  { id: "monochrome-dark", name: "Monochrome Dark", mode: "dark", bg: "#0E0E0E", layer: "#131313", surface: "#191919", border: "#2C2C2C", text: "#F0F0F0", muted: "#A8A8A8", accent: "#E8E8E8", success: "#8FD19E", warning: "#E6C27A", danger: "#F08080", info: "#9EC3E6", shadow: "none", radius: { sm: 4, md: 6, lg: 8, xl: 10 }, motion: "minimal" },
  { id: "sakura", name: "Sakura", mode: "light", bg: "#FBEFF2", layer: "#FDF5F7", surface: "#FFFFFF", border: "#F0D9E0", text: "#2E1F26", muted: "#73586A", accent: "#B8386A", success: "#2F8A5E", warning: "#A2650A", danger: "#C23A4A", info: "#4E7CC8", font: "nunito", radius: { sm: 10, md: 16, lg: 22, xl: 28 }, motion: "fluid" },
  { id: "mint", name: "Mint", mode: "light", bg: "#EAF5F1", layer: "#F2F9F6", surface: "#FFFFFF", border: "#D2E8E0", text: "#11251F", muted: "#4C6A60", accent: "#0F8A6A", success: "#1E874F", warning: "#956200", danger: "#BE3B3B", info: "#2369B8" },
  { id: "sand", name: "Sand", mode: "light", bg: "#F3EDE3", layer: "#F8F3EB", surface: "#FFFCF7", border: "#E3D8C6", text: "#2A2219", muted: "#6B5C49", accent: "#A65A1E", success: "#4D7F2A", warning: "#956200", danger: "#B23A2B", info: "#3A6E8F", font: "serif", shadow: "soft" },
  { id: "monochrome-light", name: "Monochrome Light", mode: "light", bg: "#F2F2F2", layer: "#F7F7F7", surface: "#FFFFFF", border: "#DDDDDD", text: "#111111", muted: "#555555", accent: "#1A1A1A", success: "#2E7D4F", warning: "#8A6100", danger: "#B03A2E", info: "#2B5C8A", shadow: "none", radius: { sm: 4, md: 6, lg: 8, xl: 10 }, motion: "minimal" },
  // Layout showcases: each uses one of the layout styles.
  { id: "aqua-glass", name: "Aqua Glass", mode: "light", bg: "#E8ECF2", layer: "#F0F3F7", surface: "#FFFFFF", border: "#D5DCE5", text: "#16191E", muted: "#5A6472", accent: "#0A6FE0", success: "#1E8A4C", warning: "#9A6200", danger: "#D0342C", info: "#0A6FE0", font: "system", shell: "floating", backdrop: "acrylic", transparency: 0.7, blur: 30, radius: { sm: 8, md: 10, lg: 14, xl: 18 }, shadow: "soft", motion: "snappy", sidebarWidth: 236 },
  { id: "graphite", name: "Graphite", mode: "dark", bg: "#1B1B1D", layer: "#222224", surface: "#2A2A2D", border: "#3A3A3E", text: "#F2F2F4", muted: "#A9A9B0", accent: "#4C9BFF", success: "#5CCB7B", warning: "#F0BE4C", danger: "#FF6B62", info: "#6EB4FF", font: "system", shell: "floating", backdrop: "mica", transparency: 0.6, blur: 30, radius: { sm: 8, md: 10, lg: 14, xl: 18 }, motion: "snappy", sidebarWidth: 236 },
  { id: "bloom", name: "Bloom", mode: "light", bg: "#F4F5F9", layer: "#F4F5F9", surface: "#FFFFFF", border: "#E6E8EF", text: "#15171C", muted: "#5D6270", accent: "#FF6A1F", accentText: "#15171C", success: "#1E8A54", warning: "#9A6200", danger: "#D0342C", info: "#2D6FD6", font: "nunito", shell: "tiles", sidebar: "top", radius: { sm: 12, md: 16, lg: 22, xl: 28 }, shadow: "soft", motion: "fluid" },
  { id: "bloom-night", name: "Bloom Night", mode: "dark", bg: "#0D0E12", layer: "#121318", surface: "#1A1C22", border: "#2A2D36", text: "#F1F2F5", muted: "#A3A7B3", accent: "#FF7A35", success: "#5ED39A", warning: "#F4C26B", danger: "#FF6B6B", info: "#6FA8FF", font: "nunito", shell: "tiles", sidebar: "top", radius: { sm: 12, md: 16, lg: 22, xl: 28 }, motion: "fluid" },
  { id: "carbon", name: "Carbon", mode: "dark", bg: "#101113", layer: "#151618", surface: "#1B1C1F", border: "#2B2D31", text: "#ECEDEF", muted: "#A0A3A9", accent: "#3DDC97", success: "#3DDC97", warning: "#F2C14E", danger: "#FF6170", info: "#5AB0FF", shell: "rail", density: "compact", radius: { sm: 4, md: 6, lg: 8, xl: 12 }, motion: "snappy" },
  { id: "linen", name: "Linen", mode: "light", bg: "#F5F2EC", layer: "#F9F7F2", surface: "#FFFFFF", border: "#E4DED2", text: "#1F1C17", muted: "#625A4D", accent: "#2F6F5E", success: "#2E7D4F", warning: "#8A6100", danger: "#B03A2E", info: "#2B5C8A", font: "serif", shell: "rail", shadow: "soft", radius: { sm: 6, md: 8, lg: 12, xl: 16 } },
  { id: "horizon", name: "Horizon", mode: "light", bg: "#EEF2F8", layer: "#F6F8FC", surface: "#FFFFFF", border: "#DAE1EC", text: "#0F1724", muted: "#4F5D73", accent: "#3456D9", success: "#1E8A54", warning: "#9A6200", danger: "#C7343A", info: "#3456D9", sidebar: "top", radius: { sm: 8, md: 12, lg: 16, xl: 22 }, motion: "slide" },
  { id: "aurora", name: "Aurora", mode: "dark", bg: "#07121A", layer: "#0B1822", surface: "#10202D", border: "#1D3446", text: "#E6F4FB", muted: "#93B4C6", accent: "#5CF2C2", success: "#5CF2C2", warning: "#F7D36B", danger: "#FF7A8A", info: "#7CB8FF", sidebar: "top", shell: "floating", shadow: "glow", radius: { sm: 10, md: 14, lg: 20, xl: 26 }, motion: "fluid" },
  { id: "lagoon", name: "Lagoon", mode: "dark", bg: "#0A1A1C", layer: "#0E2225", surface: "#122B2F", border: "#1F4045", text: "#E2F4F3", muted: "#8FB8B5", accent: "#36D1C4", success: "#5BD69A", warning: "#F2C86A", danger: "#FF7A7A", info: "#6EB6FF", font: "nunito", shell: "floating", radius: { sm: 10, md: 14, lg: 20, xl: 26 }, motion: "fluid" },
  { id: "studio", name: "Studio", mode: "light", bg: "#ECEEF1", layer: "#F4F5F7", surface: "#FFFFFF", border: "#D9DDE3", text: "#14171C", muted: "#596171", accent: "#6941C6", success: "#1E8A54", warning: "#9A6200", danger: "#C7343A", info: "#2B6CB0", font: "system", shell: "floating", sidebar: "right", radius: { sm: 8, md: 10, lg: 14, xl: 18 }, shadow: "soft", motion: "snappy" },
  { id: "southpaw", name: "Southpaw", mode: "dark", bg: "#14161B", layer: "#191C22", surface: "#1F232A", border: "#30353F", text: "#E9EBEF", muted: "#A2A8B4", accent: "#F5A524", success: "#6CCB8A", warning: "#F5A524", danger: "#F27474", info: "#6CA8F0", sidebar: "right", motion: "slide" },
  { id: "ink", name: "Ink", mode: "dark", bg: "#0B0C10", layer: "#0F1015", surface: "#15161C", border: "#262833", text: "#EDEEF3", muted: "#9EA1B0", accent: "#7C8CFF", success: "#62D29A", warning: "#EFC25E", danger: "#FF6E7F", info: "#5FB3F5", font: "mono", shell: "rail", radius: { sm: 2, md: 4, lg: 6, xl: 8 }, shadow: "none", motion: "minimal" },
  { id: "citrus", name: "Citrus", mode: "light", bg: "#F6F7EE", layer: "#FAFBF4", surface: "#FFFFFF", border: "#E2E5D3", text: "#1A1D12", muted: "#5B6148", accent: "#5C8A00", success: "#2E7D32", warning: "#8F5E00", danger: "#C0392B", info: "#2B6CB0", font: "nunito", shell: "tiles", radius: { sm: 12, md: 16, lg: 22, xl: 28 }, shadow: "soft", motion: "fluid" },
  { id: "arcade", name: "Arcade", mode: "dark", bg: "#0B0716", layer: "#110B20", surface: "#18102C", border: "#34205C", text: "#F5EEFF", muted: "#B9A8E0", accent: "#00E5FF", success: "#2CF6B3", warning: "#FFE14D", danger: "#FF4D8D", info: "#B07CFF", shell: "tiles", sidebar: "top", shadow: "glow", radius: { sm: 4, md: 8, lg: 12, xl: 16 }, motion: "snappy" },
  { id: "harbor", name: "Harbor", mode: "light", bg: "#EEF3F7", layer: "#F5F8FB", surface: "#FFFFFF", border: "#D6E0EA", text: "#0F1B26", muted: "#4E6070", accent: "#0B72C9", success: "#1E8A54", warning: "#9A6200", danger: "#C7343A", info: "#0B72C9", font: "system", shell: "dock", radius: { sm: 10, md: 14, lg: 18, xl: 24 }, shadow: "soft", motion: "fluid" },
  { id: "orbit", name: "Orbit", mode: "dark", bg: "#0A0B10", layer: "#0E1016", surface: "#15171F", border: "#262A36", text: "#EEF0F6", muted: "#A0A6B8", accent: "#8B7BFF", success: "#5ED6A0", warning: "#F3C86A", danger: "#FF7088", info: "#64B5FF", shell: "dock", shadow: "glow", radius: { sm: 10, md: 14, lg: 18, xl: 24 }, motion: "fluid" },
  { id: "pop", name: "Pop", mode: "light", bg: "#FFF7EC", layer: "#FFFBF4", surface: "#FFFFFF", border: "#F1DFC6", text: "#1F160C", muted: "#6B573F", accent: "#C92F35", success: "#2F8A4E", warning: "#9A5B00", danger: "#C7343A", info: "#2563C9", font: "nunito", shell: "dock", radius: { sm: 12, md: 18, lg: 24, xl: 30 }, shadow: "soft", motion: "snappy" },
  { id: "editorial", name: "Editorial", mode: "light", bg: "#FAFAF7", layer: "#FAFAF7", surface: "#FFFFFF", border: "#E3E1DA", text: "#141412", muted: "#5C5B55", accent: "#B4232A", success: "#2E7D4F", warning: "#8A6100", danger: "#B4232A", info: "#2B5C8A", font: "serif", shell: "flat", shadow: "none", radius: { sm: 2, md: 4, lg: 4, xl: 6 }, motion: "minimal" },
  { id: "noir", name: "Noir", mode: "dark", bg: "#0C0C0C", layer: "#0C0C0C", surface: "#141414", border: "#2A2A2A", text: "#F3F1EC", muted: "#A9A69E", accent: "#E8C872", success: "#8FD19E", warning: "#E8C872", danger: "#F08080", info: "#9EC3E6", font: "serif", shell: "flat", shadow: "none", radius: { sm: 2, md: 4, lg: 4, xl: 6 }, motion: "minimal" },
  { id: "blueprint", name: "Blueprint", mode: "dark", bg: "#0B2340", layer: "#0B2340", surface: "#0F2B4D", border: "#2A4D78", text: "#E6F0FF", muted: "#9DB6D8", accent: "#FFD166", success: "#7FE0A8", warning: "#FFD166", danger: "#FF8A8A", info: "#8CC8FF", font: "mono", shell: "flat", sidebar: "top", shadow: "none", radius: { sm: 0, md: 2, lg: 2, xl: 4 }, motion: "minimal" },
  { id: "matcha", name: "Matcha", mode: "light", bg: "#EFF3E8", layer: "#F5F8F0", surface: "#FFFFFF", border: "#D9E2CC", text: "#18200F", muted: "#536046", accent: "#4F7A28", success: "#2E7D32", warning: "#8F5E00", danger: "#B53A2E", info: "#2B6CB0", font: "nunito", shell: "tiles", sidebar: "top", radius: { sm: 12, md: 16, lg: 22, xl: 28 }, shadow: "soft", motion: "fluid" },
  { id: "cobalt", name: "Cobalt", mode: "dark", bg: "#0A1428", layer: "#0D1931", surface: "#12203D", border: "#22355E", text: "#E7EEFF", muted: "#9CB0D9", accent: "#4D8DFF", success: "#4FD1A5", warning: "#F5C45A", danger: "#FF7B7B", info: "#7CC4FF", shell: "rail", sidebar: "right", motion: "snappy" },
  { id: "copper", name: "Copper", mode: "dark", bg: "#17120F", layer: "#1D1713", surface: "#251D18", border: "#3D3029", text: "#F6ECE4", muted: "#C2AB9B", accent: "#E08A4F", success: "#8CCB6E", warning: "#F0BE4C", danger: "#FF6B62", info: "#7DB7F0", shell: "floating", backdrop: "mica", transparency: 0.6, blur: 24, radius: { sm: 8, md: 12, lg: 16, xl: 22 }, motion: "slide" },
  { id: "glacier", name: "Glacier", mode: "light", bg: "#EAF2F6", layer: "#F2F7FA", surface: "#FFFFFF", border: "#D3E2EA", text: "#0C1B24", muted: "#4A6472", accent: "#0E7C9B", success: "#1E8A54", warning: "#9A6200", danger: "#C7343A", info: "#2B6CB0", sidebar: "top", shell: "floating", backdrop: "acrylic", transparency: 0.7, blur: 30, radius: { sm: 10, md: 14, lg: 20, xl: 26 }, shadow: "soft", motion: "fluid" },
  // Material Design 1 (2014), 2 (2018) and 3 (2021), from each version's published baseline palette.
  { id: "material-1", name: "Material 1", mode: "light", bg: "#FAFAFA", layer: "#F5F5F5", surface: "#FFFFFF", border: "#E0E0E0", borderStrong: "#BDBDBD", text: "#212121", muted: "#757575", accent: "#3F51B5", success: "#388E3C", warning: "#EF6C00", danger: "#D32F2F", info: "#1976D2", font: "roboto", radius: { sm: 2, md: 2, lg: 2, xl: 2 }, shadow: "paper", motion: "snappy" },
  { id: "material-1-dark", name: "Material 1 Dark", mode: "dark", bg: "#303030", layer: "#212121", surface: "#424242", border: "#555555", text: "#FFFFFF", muted: "#BDBDBD", accent: "#FF4081", success: "#69F0AE", warning: "#FFD740", danger: "#FF5252", info: "#40C4FF", font: "roboto", radius: { sm: 2, md: 2, lg: 2, xl: 2 }, shadow: "paper", motion: "snappy" },
  { id: "material-2", name: "Material 2", mode: "light", bg: "#FAFAFA", layer: "#F5F5F5", surface: "#FFFFFF", border: "#E0E0E0", text: "#1F1F1F", muted: "#666666", accent: "#6200EE", accentSoft: "#EDE0FD", success: "#2E7D32", warning: "#B26A00", danger: "#B00020", info: "#1565C0", font: "roboto", radius: { sm: 4, md: 4, lg: 4, xl: 8 }, shadow: "paper", motion: "slide" },
  { id: "material-2-dark", name: "Material 2 Dark", mode: "dark", bg: "#121212", layer: "#1E1E1E", surface: "#252525", hover: "#2C2C2C", border: "#333333", text: "#DEDEDE", muted: "#A0A0A0", accent: "#BB86FC", success: "#66BB6A", warning: "#FFB74D", danger: "#CF6679", info: "#03DAC6", font: "roboto", radius: { sm: 4, md: 4, lg: 4, xl: 8 }, shadow: "deep", motion: "slide" },
  { id: "material-3", name: "Material 3", mode: "light", bg: "#FEF7FF", layer: "#F3EDF7", surface: "#F7F2FA", hover: "#ECE6F0", border: "#CAC4D0", borderStrong: "#79747E", text: "#1D1B20", muted: "#49454F", accent: "#6750A4", accentSoft: "#E8DEF8", accentText: "#FFFFFF", success: "#386A20", warning: "#7D5700", danger: "#B3261E", info: "#00639B", font: "roboto", radius: { sm: 8, md: 20, lg: 12, xl: 28 }, shadow: "none", motion: "fluid" },
  { id: "material-3-dark", name: "Material 3 Dark", mode: "dark", bg: "#141218", layer: "#211F26", surface: "#1D1B20", hover: "#2B2930", border: "#49454F", borderStrong: "#938F99", text: "#E6E0E9", muted: "#CAC4D0", accent: "#D0BCFF", accentSoft: "#4A4458", accentText: "#381E72", success: "#9CD67D", warning: "#F8BD42", danger: "#F2B8B5", info: "#93CCFF", font: "roboto", radius: { sm: 8, md: 20, lg: 12, xl: 28 }, shadow: "none", motion: "fluid" },
  { id: "paper", name: "Paper", mode: "light", bg: "#F3F3F1", layer: "#F8F8F6", surface: "#FFFFFF", border: "#E2E2DE", text: "#1C1C1A", muted: "#5D5D57", accent: "#2B4C7E", success: "#2E7D4F", warning: "#8A6100", danger: "#B03A2E", font: "serif", shadow: "none", radius: { sm: 2, md: 4, lg: 6, xl: 8 }, motion: "minimal" },
];

const dir = new URL("../src/themes/builtin/", import.meta.url);
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) unlinkSync(new URL(f, dir));
for (const p of P) writeFileSync(new URL(`${p.id}.theme.json`, dir), JSON.stringify(theme(p), null, 2) + "\n");
console.log(`themes: ${P.length}`);
