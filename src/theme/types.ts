export type ColorToken =
  | "bg" | "layer" | "surface" | "surfaceHover" | "border" | "borderStrong"
  | "text" | "textMuted" | "textFaint" | "accent" | "accentText" | "accentSoft"
  | "success" | "warning" | "danger" | "info" | "focus";

export const COLOR_TOKENS: ColorToken[] = [
  "bg", "layer", "surface", "surfaceHover", "border", "borderStrong",
  "text", "textMuted", "textFaint", "accent", "accentText", "accentSoft",
  "success", "warning", "danger", "info", "focus",
];

export type FontKey = "manrope" | "nunito" | "roboto" | "serif" | "mono" | "system";
export type Shadow = "none" | "soft" | "deep" | "glow" | "paper";
export type Transition = "fade" | "slide" | "scale" | "morph";
export type ReducedMotion = "system" | "always" | "never";
export type Backdrop = "none" | "mica" | "acrylic";
export type SidebarPos = "left" | "right" | "top";
/** Window layout: classic panel, floating inset sidebar, collapsed icon rail, tile-based home, bottom dock, or flat borderless pages. */
export type ShellStyle = "classic" | "floating" | "rail" | "tiles" | "dock" | "flat";
export const SHELL_STYLES: ShellStyle[] = ["classic", "floating", "rail", "tiles", "dock", "flat"];

export interface MotionProfile {
  stiffness: number;
  damping: number;
  mass: number;
  durationScale: number;
  stagger: number;
  transition: Transition;
  reducedMotion: ReducedMotion;
  parallax: boolean;
}

export interface Theme {
  schema: 1;
  id: string;
  name: string;
  mode: "dark" | "light";
  colors: Record<ColorToken, string>;
  radius: { sm: number; md: number; lg: number; xl: number };
  density: "compact" | "comfortable";
  font: { family: FontKey; scale: number };
  blur: number;
  transparency: number;
  shadow: Shadow;
  iconStroke: number;
  backdrop: Backdrop;
  layout: { sidebar: SidebarPos; sidebarWidth: number; shell: ShellStyle };
  motion: MotionProfile;
  /** Optional small background image (data URI only, validated). */
  image?: string;
}
