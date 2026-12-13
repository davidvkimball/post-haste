// Screenshots of the production build in headless Chromium (muted):
//   node scripts/shots.mjs <outDir> [--reduce] [--only=name,name] [--cover]
// Shoots every screen at 390 and 1440 wide; --cover also renders docs/cover.png and
// public/social.png from scripts/cover/cover.html. Needs playwright-core (from the page-check
// cache, or set PW_CORE) and Chromium (CHROMIUM, default /usr/bin/chromium). Build first.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, extname } from "node:path";

const args = process.argv.slice(2);
const out = resolve(args.find((a) => !a.startsWith("--")) ?? "shots");
const reduce = args.includes("--reduce");
const only = (args.find((a) => a.startsWith("--only="))?.slice(7) ?? "").split(",").filter(Boolean);
mkdirSync(out, { recursive: true });

const require = createRequire(process.env.PW_CORE ?? join(homedir(), ".cache", "page-check", "package.json"));
const { chromium } = require("playwright-core");

const dist = resolve("dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const server = createServer((req, res) => {
  let p = join(dist, decodeURIComponent((req.url ?? "/").split("?")[0]));
  if (p.endsWith("/")) p += "index.html";
  if (!p.startsWith(dist) || !existsSync(p)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" }).end(readFileSync(p));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

// name: [query, action]
const SHOTS = {
  title: ["", null],
  help: ["", async (p) => { await p.click("#help-open"); }],
  play: ["?shot=play&t=50000", null],
  route: ["?shot=play&t=26000&fx=1", null],
  results: ["?shot=results", null],
  versus: ["?shot=play&mode=versus&t=50000", null],
  vsresults: ["?shot=results&mode=versus", null],
  throw: ["", async (p) => {
    // a real sort, caught mid-throw: start a shift, wait out the countdown, press the right key
    await p.click('[data-start="shift"]');
    await p.waitForTimeout(3600);
    await p.keyboard.press("ArrowLeft");
    await p.waitForTimeout(110);
  }],
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium", headless: true, args: ["--mute-audio", "--autoplay-policy=user-gesture-required"] });
try {
  if (args.includes("--cover")) {
    // docs/cover.png (1500 x 1000) and public/social.png (1200 x 630, the cover's middle band)
    const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
    await page.goto("file://" + resolve("scripts/cover/cover.html"));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve("docs/cover.png") });
    const social = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 0.8 });
    await social.goto("file://" + resolve("scripts/cover/cover.html"));
    await social.evaluate(() => document.fonts.ready);
    await social.screenshot({ path: resolve("public/social.png"), clip: { x: 0, y: 106.25, width: 1500, height: 787.5 } });
    console.log("docs/cover.png\npublic/social.png");
  }
  for (const vp of [{ w: 390, h: 844, m: true }, { w: 1440, h: 900, m: false }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.m ? 2 : 1, isMobile: vp.m, hasTouch: vp.m, reducedMotion: reduce ? "reduce" : "no-preference" });
    for (const [name, [q, act]] of Object.entries(SHOTS)) {
      if (only.length && !only.includes(name)) continue;
      const page = await ctx.newPage();
      await page.addInitScript(() => { try { localStorage.setItem("ph-muted", "1"); } catch {} });
      await page.goto(base + q);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(name === "results" || name === "vsresults" ? 1600 : 500);
      if (act) await act(page);
      const file = join(out, `${name}-${vp.w}${reduce ? "-reduced" : ""}.png`);
      await page.screenshot({ path: file });
      console.log(file);
      await page.close();
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
