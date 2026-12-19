// Share codes and declarative presets. Presets contain only tweak IDs; themes
// are validated with validateTheme before use.
import { validateTheme } from "../theme/schema";
import type { Theme } from "../theme/types";
import type { Tweak } from "./types";

const PREFIX = { theme: "LATHE-T1:", preset: "LATHE-P1:" } as const;

function toB64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encode(kind: keyof typeof PREFIX, value: unknown): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(value));
  return PREFIX[kind] + toB64Url(await pipe(raw, new CompressionStream("deflate-raw")));
}

export async function decode(code: string): Promise<{ kind: keyof typeof PREFIX; value: unknown }> {
  const c = code.trim();
  const kind = (Object.keys(PREFIX) as (keyof typeof PREFIX)[]).find((k) => c.startsWith(PREFIX[k]));
  if (!kind) throw new Error("Not a Lathe share code.");
  const body = c.slice(PREFIX[kind].length);
  if (body.length > 300_000) throw new Error("Share code is too long.");
  const raw = await pipe(fromB64Url(body), new DecompressionStream("deflate-raw"));
  if (raw.length > 1_000_000) throw new Error("Share code is too large.");
  return { kind, value: JSON.parse(new TextDecoder().decode(raw)) };
}

export interface Preset {
  schema: 1;
  kind: "lathe-preset";
  name: string;
  tweaks: string[];
}

export function makePreset(name: string, ids: string[]): Preset {
  return { schema: 1, kind: "lathe-preset", name, tweaks: [...ids].sort() };
}

/**
 * Read an untrusted preset. Only known catalog IDs survive; Danger Zone
 * tweaks are always stripped (the user must add them manually after unlocking).
 */
export function parsePreset(input: unknown, catalog: Tweak[]) {
  const o = input as Record<string, unknown>;
  if (!o || typeof o !== "object" || o.kind !== "lathe-preset" || !Array.isArray(o.tweaks)) throw new Error("Not a Lathe preset.");
  const name = typeof o.name === "string" ? o.name.slice(0, 80) : "Preset";
  const ids = (o.tweaks as unknown[]).map((x) => (typeof x === "string" ? x : (x as { id?: unknown })?.id)).filter((x): x is string => typeof x === "string");
  const byId = new Map(catalog.map((t) => [t.id, t]));
  const ok: string[] = [];
  let stripped = 0;
  let unknown = 0;
  for (const id of new Set(ids)) {
    const t = byId.get(id);
    if (!t || !t.osOk || !t.hwOk) unknown++;
    else if (t.risk === "dangerous") stripped++;
    else ok.push(id);
  }
  return { name, ids: ok, stripped, unknown };
}

export function parseTheme(input: unknown): Theme {
  const { theme, errors } = validateTheme(input);
  if (!theme) throw new Error(errors.join(" "));
  return { ...theme, id: `custom-${Date.now().toString(36)}` };
}

export const GALLERY_INDEX = "https://raw.githubusercontent.com/mythiumv/lathe/main/gallery/index.json";
