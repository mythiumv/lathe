// Writes the updater manifest for a locally built release:
//   node scripts/latest-json.mjs "release notes"
// Reads the version from tauri.conf.json and the signature next to the NSIS installer.
import { readFileSync, writeFileSync } from "node:fs";

const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
const v = conf.version;
const dir = "src-tauri/target/release/bundle/nsis";
const exe = `Lathe_${v}_x64-setup.exe`;
const signature = readFileSync(`${dir}/${exe}.sig`, "utf8").trim();
if (!signature) throw new Error(`${exe}.sig is empty: build with TAURI_SIGNING_PRIVATE_KEY set.`);
const repo = new URL(conf.plugins.updater.endpoints[0]).pathname.split("/").slice(1, 3).join("/");
const entry = { signature, url: `https://github.com/${repo}/releases/download/v${v}/${exe}` };
const manifest = {
  version: v,
  notes: process.argv[2] ?? "",
  pub_date: new Date().toISOString(),
  platforms: { "windows-x86_64": entry, "windows-x86_64-nsis": entry },
};
writeFileSync(`${dir}/latest.json`, JSON.stringify(manifest, null, 2));
console.log(`${dir}/latest.json for ${repo} v${v}`);
