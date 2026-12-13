// The ?shot=results hook plays a scripted shift (with mistakes, route changes, forwarded
// and express mail) through the real page, so this checks the results screen end to end.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Window } from "happy-dom";

const astro = readFileSync(new URL("../src/pages/index.astro", import.meta.url), "utf8");
const body = astro.slice(astro.indexOf("<body>") + 6, astro.indexOf("<script src"));
const window = new Window({ url: "http://localhost/?shot=results" });
const g = globalThis as Record<string, unknown>;
for (const k of ["document", "localStorage", "HTMLElement", "HTMLButtonElement", "navigator", "requestAnimationFrame", "cancelAnimationFrame", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "KeyboardEvent"]) {
  Object.defineProperty(g, k, { value: (window as unknown as Record<string, unknown>)[k], configurable: true, writable: true });
}
g.window = window;
window.document.body.innerHTML = body;
// @ts-expect-error a query string gives this file its own copy of the page script
await import("../src/scripts/play.ts?results");
after(() => window.happyDOM.close());

test("a full scripted shift ends on the results screen; the screenshot hook saves nothing", async () => {
  await new Promise((r) => window.setTimeout(r, 700));
  const doc = window.document;
  assert.equal(doc.querySelector("#screen-results")!.hasAttribute("hidden"), false);
  assert.equal(doc.querySelector("#results-title")!.textContent, "The 5 PM truck is loaded");
  const text = doc.querySelector("#results-body")!.textContent!;
  assert.match(text, /New personal best/);
  assert.match(text, /5:00 PM/);
  const score = Number(doc.querySelector(".big")!.textContent!.replace(/\D/g, ""));
  assert.ok(score > 1500, `score ${score}`);
  assert.equal(window.localStorage.getItem("ph-best-shift"), null);
  assert.equal(window.localStorage.length, 0);
  assert.equal(doc.querySelectorAll(".sheet-list li").length, 8);
  assert.match(text, /pts to /);
  const share = (doc.querySelector("#share") as unknown as HTMLElement).dataset.text!;
  assert.match(share, /^Post Haste shift: \d+ pts, \d+ letters [▁▂▃▄▅▆▇█]{8} [A-Z]/);
  assert.doesNotMatch(share, /—/);
  assert.equal((doc.querySelector("#share") as unknown as HTMLElement).hidden, false);
});
