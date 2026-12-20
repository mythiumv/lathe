// README art: renders art.html (#banner, #social) to PNG with installed Edge.
// npm i --no-save playwright-core && node scripts/readme/art.mjs docs/assets
import { chromium } from "playwright-core";
const [out] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", args: ["--allow-file-access-from-files"] });
const p = await b.newPage({ viewport: { width: 1400, height: 800 }, deviceScaleFactor: 2 });
for (const m of ["banner", "social"]) {
  await p.goto(`${new URL("art.html", import.meta.url)}#${m}`);
  await p.reload();
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(400);
  await p.locator(`#${m}`).screenshot({ path: `${out}/${m}.png`, omitBackground: true });
  console.log(m);
}
await b.close();
