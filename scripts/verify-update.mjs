// Checks a published release the way the updater does: downloads latest.json and
// the installer, then verifies the minisign signature with the public key in
// tauri.conf.json.  Usage: node scripts/verify-update.mjs
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
const b64 = (s) => Buffer.from(s, "base64");
const line = (text, i) => text.split("\n")[i].trim();

// Public key: base64 of "untrusted comment\n<base64: 'Ed' | key id (8) | key (32)>".
const pk = b64(line(b64(conf.plugins.updater.pubkey).toString(), 1));
const keyId = pk.subarray(2, 10);
const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), pk.subarray(10)]), format: "der", type: "spki" });

const manifest = await (await fetch(conf.plugins.updater.endpoints[0])).json();
const entry = manifest.platforms["windows-x86_64"];
const file = Buffer.from(await (await fetch(entry.url)).arrayBuffer());

// Signature: base64 of the .minisig text; line 1 is 'ED' | key id | sig over BLAKE2b-512(file).
const sigText = b64(entry.signature).toString();
const sig = b64(line(sigText, 1));
const trusted = line(sigText, 2).replace(/^trusted comment: /, "");
const global = b64(line(sigText, 3));

const checks = {
  "algorithm is prehashed Ed25519": sig.subarray(0, 2).toString() === "ED",
  "signed with this app's key": sig.subarray(2, 10).equals(keyId),
  "installer signature valid": verify(null, createHash("blake2b512").update(file).digest(), key, sig.subarray(10)),
  "trusted comment signature valid": verify(null, Buffer.concat([sig.subarray(10), Buffer.from(trusted)]), key, global),
};
console.log(`v${manifest.version}: ${entry.url} (${file.length} bytes)`);
for (const [name, ok] of Object.entries(checks)) console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
