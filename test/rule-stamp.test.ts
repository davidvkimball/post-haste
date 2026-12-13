// New rules land as a stamp with a pause: fast-forward the page clock to 10 AM.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Window } from "happy-dom";

const astro = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
const body = astro.slice(astro.indexOf("<body>") + 6, astro.indexOf("<script src"));
const window = new Window({ url: "http://localhost/" });
const g = globalThis as Record<string, unknown>;
for (const k of ["document", "localStorage", "HTMLElement", "HTMLButtonElement", "navigator", "requestAnimationFrame", "cancelAnimationFrame", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "KeyboardEvent", "PointerEvent", "MouseEvent"]) {
  Object.defineProperty(g, k, { value: (window as unknown as Record<string, unknown>)[k], configurable: true, writable: true });
}
g.window = window;
window.document.body.innerHTML = body;
let offset = 0;
const realNow = performance.now.bind(performance);
performance.now = () => realNow() + offset;
// @ts-expect-error a query string gives this file its own copy of the page script
await import("../src/scripts/play.ts?rulestamp");
after(() => window.happyDOM.close());
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

test("at 10 AM the new rule is stamped on the desk", async () => {
  const doc = window.document;
  (doc.querySelector("[data-start=shift]") as unknown as HTMLButtonElement).click();
  await sleep(2300); // countdown
  let seen = "";
  for (let i = 0; i < 400 && !seen; i++) {
    offset += 100; // skip ahead in small steps so every hour event fires
    await sleep(5);
    const s = doc.querySelector(".route-stamp.show");
    if (s && /stamp/i.test(s.textContent ?? "")) seen = s.textContent!;
  }
  assert.equal(seen, "No stamp? Return");
});
