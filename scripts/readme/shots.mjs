// README screenshots of the browser preview. Start it first: npx vite --port 5199
// npm i --no-save playwright-core && node scripts/readme/shots.mjs docs/screenshots
import { chromium } from "playwright-core";

const OUT = process.argv[2];
const URL = "http://localhost:5199/";
const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
const nav = (name) => page.locator("nav").getByRole("button", { name, exact: false }).first().click();
const settle = (ms = 700) => page.waitForTimeout(ms);
const shot = async (name) => { await settle(); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log("shot", name); };

await page.goto(URL);
await page.waitForSelector("nav");
await settle(1500);
await shot("home");

await nav("Privacy and telemetry");
await settle();
await page.locator(".tweak").nth(1).locator("button[aria-expanded]").first().click().catch(() => page.locator(".tweak").nth(1).click());
await shot("category");

await nav("Smart Optimize");
await page.getByRole("button", { name: "Continue" }).click();
await page.getByRole("radio", { name: /Gaming/ }).click();
await page.getByRole("button", { name: "Continue" }).click();
await shot("wizard");

await nav("Danger Zone");
await shot("danger");

await nav("Home");
await page.locator(".tool", { hasText: "Cleanup" }).click();
await page.getByRole("button", { name: /^Scan$/ }).click();
await settle(2500);
await shot("cleanup");

await nav("Home");
await page.locator(".tool", { hasText: "Monitor" }).click();
await settle(3500);
await shot("monitor");

await nav("Themes");
await shot("themes");
await page.locator("#theme-fluid .theme-pick").click();
await nav("Home");
await settle(1500);
await shot("home-fluid");

await browser.close();
