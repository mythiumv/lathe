// Copies the README's Features table into the docs site, so the two never drift apart.
import { readFileSync, writeFileSync } from "node:fs";

const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const table = readme.match(/^## Features\n+([\s\S]*?)\n+^## /m)?.[1];
if (!table) throw new Error("README.md has no ## Features section");
writeFileSync(
  new URL("../src/content/docs/guides/features.md", import.meta.url),
  `---\ntitle: "Features"\ndescription: "What each part of Lathe does."\n---\n\n<!-- Generated from README.md by scripts/sync-readme.mjs. Edit the README instead. -->\n\n${table}\n`,
);
