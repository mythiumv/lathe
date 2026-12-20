// Read-only: checks every ID in src-tauri/catalog/apps.json exists in winget.
// Usage: node scripts/verify-apps.mjs
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const apps = JSON.parse(readFileSync("src-tauri/catalog/apps.json", "utf8"));
const bad = [];
for (const a of apps) {
  const r = spawnSync("winget", ["show", "--id", a.id, "--exact", "--accept-source-agreements", "--disable-interactivity"], { encoding: "utf8" });
  if (r.status !== 0) bad.push(`${a.id} (exit ${r.status})`);
}
console.log(`${apps.length - bad.length}/${apps.length} verified`);
for (const b of bad) console.log("FAIL", b);
process.exit(bad.length ? 1 : 0);
