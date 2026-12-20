import { COLOR_TOKENS, SHELL_STYLES, type Theme } from "./types";

const HEX = /^#[0-9a-fA-F]{6}$/;
const FONTS = ["manrope", "nunito", "roboto", "serif", "mono", "system"];
const MAX_IMAGE = 200 * 1024;

const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const oneOf = (v: unknown, list: string[]) => typeof v === "string" && list.includes(v);

/**
 * Validate an untrusted theme. Only known tokens with strictly typed values
 * are copied, so imported themes cannot inject CSS or reference remote URLs.
 */
export function validateTheme(input: unknown): { theme?: Theme; errors: string[] } {
  const errors: string[] = [];
  const o = input as Record<string, any>;
  if (!o || typeof o !== "object") return { errors: ["Not a theme object."] };
  if (o.schema !== 1) errors.push("Unsupported theme schema version.");
  if (typeof o.name !== "string" || !o.name.trim() || o.name.length > 60) errors.push("Theme name must be 1-60 characters.");
  if (!oneOf(o.mode, ["dark", "light"])) errors.push("Mode must be dark or light.");
  const colors: Record<string, string> = {};
  for (const k of COLOR_TOKENS) {
    const v = o.colors?.[k];
    if (typeof v !== "string" || !HEX.test(v)) errors.push(`Color ${k} must be a #RRGGBB value.`);
    else colors[k] = v;
  }
  const r = o.radius ?? {};
  for (const k of ["sm", "md", "lg", "xl"]) if (!num(r[k], 0, 48)) errors.push(`Radius ${k} must be 0-48.`);
  if (!oneOf(o.density, ["compact", "comfortable"])) errors.push("Density must be compact or comfortable.");
  if (!oneOf(o.font?.family, FONTS) || !num(o.font?.scale, 0.8, 1.3)) errors.push("Font family or scale is invalid.");
  if (!num(o.blur, 0, 60) || !num(o.transparency, 0.3, 1)) errors.push("Blur or transparency is out of range.");
  if (!oneOf(o.shadow, ["none", "soft", "deep", "glow", "paper"])) errors.push("Shadow style is invalid.");
  if (!num(o.iconStroke, 1, 3)) errors.push("Icon stroke must be 1-3.");
  if (!oneOf(o.backdrop, ["none", "mica", "acrylic"])) errors.push("Backdrop is invalid.");
  if (!oneOf(o.layout?.sidebar, ["left", "right", "top"]) || !num(o.layout?.sidebarWidth, 180, 360)) errors.push("Layout is invalid.");
  // Themes made before layout styles existed have no shell: they keep the classic layout.
  const shell = o.layout?.shell ?? "classic";
  if (!oneOf(shell, SHELL_STYLES)) errors.push("Layout style is invalid.");
  const m = o.motion ?? {};
  if (!num(m.stiffness, 20, 1200) || !num(m.damping, 1, 120) || !num(m.mass, 0.1, 5) || !num(m.durationScale, 0, 3) || !num(m.stagger, 0, 0.3))
    errors.push("Motion values are out of range.");
  if (!oneOf(m.transition, ["fade", "slide", "scale", "morph"]) || !oneOf(m.reducedMotion, ["system", "always", "never"]))
    errors.push("Motion transition or reduced-motion setting is invalid.");
  if (o.image !== undefined) {
    if (typeof o.image !== "string" || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(o.image)) errors.push("Images must be PNG, JPEG or WebP data URIs.");
    else if (o.image.length > MAX_IMAGE) errors.push("Image is larger than 200 KB.");
  }
  if (errors.length) return { errors };
  const id = typeof o.id === "string" && /^[a-z0-9-]{1,48}$/.test(o.id) ? o.id : `custom-${Date.now().toString(36)}`;
  return {
    errors,
    theme: {
      schema: 1,
      id,
      name: o.name.trim(),
      mode: o.mode,
      colors: colors as Theme["colors"],
      radius: { sm: r.sm, md: r.md, lg: r.lg, xl: r.xl },
      density: o.density,
      font: { family: o.font.family, scale: o.font.scale },
      blur: o.blur,
      transparency: o.transparency,
      shadow: o.shadow,
      iconStroke: o.iconStroke,
      backdrop: o.backdrop,
      layout: { sidebar: o.layout.sidebar, sidebarWidth: o.layout.sidebarWidth, shell },
      motion: {
        stiffness: m.stiffness, damping: m.damping, mass: m.mass, durationScale: m.durationScale, stagger: m.stagger,
        transition: m.transition, reducedMotion: m.reducedMotion, parallax: !!m.parallax,
      },
      ...(o.image ? { image: o.image } : {}),
    },
  };
}
