import { readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const defs = [];
const text = {};
const counts = {};

for (const file of readdirSync(join(here, "src")).filter((f) => f.endsWith(".mjs")).sort()) {
  const mod = await import(pathToFileURL(join(here, "src", file)).href);
  for (const { def, text: tx } of mod.default) {
    const category = mod.category;
    if (text[def.id]) throw new Error(`duplicate tweak id ${def.id}`);
    if (def.risk === "dangerous" && def.recommended) throw new Error(`${def.id}: dangerous tweaks cannot be recommended`);
    if (def.risk === "dangerous" && !tx.warn) throw new Error(`${def.id}: dangerous tweaks need a warning`);
    defs.push({ ...def, category: def.risk === "dangerous" ? "danger" : category });
    text[def.id] = tx;
    const c = def.risk === "dangerous" ? "danger" : category;
    counts[c] = (counts[c] ?? 0) + 1;
  }
}

mkdirSync(join(root, "src-tauri", "catalog"), { recursive: true });
writeFileSync(join(root, "src-tauri", "catalog", "catalog.json"), JSON.stringify(defs, null, 1) + "\n");
const flat = {};
for (const [id, tx] of Object.entries(text)) for (const [k, v] of Object.entries(tx)) flat[`${id}.${k}`] = v;
writeFileSync(join(root, "src", "locales", "en", "tweaks.json"), JSON.stringify(flat, null, 2) + "\n");
console.log(`catalog: ${defs.length} tweaks`, counts);
