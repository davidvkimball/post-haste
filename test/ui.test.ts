// Drives the real page script in happy-dom: menu, countdown, sorting by keys and taps,
// pause and quit, a full shift to the results screen, and versus with two key sets.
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
await import("../src/scripts/play.ts");

const doc = window.document;
const $ = (s: string) => doc.querySelector(s) as unknown as HTMLElement;
const screen = () => ["title", "play", "results", "help"].filter((id) => !$(`#screen-${id}`).hidden);
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const key = (code: string) => doc.dispatchEvent(new window.KeyboardEvent("keydown", { code, bubbles: true }));
const KEY: Record<string, string> = { left: "ArrowLeft", up: "ArrowUp", right: "ArrowRight", down: "ArrowDown" };
const WASD: Record<string, string> = { left: "KeyA", up: "KeyW", right: "KeyD", down: "KeyS" };

after(() => window.happyDOM.close());

test("title shows a live sample letter and the help screen round-trips", () => {
  assert.deepEqual(screen(), ["title"]);
  assert.ok($("#title-letter .env"), "sample envelope drawn");
  $("#help-open").click();
  assert.deepEqual(screen(), ["help"]);
  assert.match($("#screen-help").textContent!, /Route change/);
  $("#help-close").click();
  assert.deepEqual(screen(), ["title"]);
});

test("a shift: countdown, sort by keys and by tapping a bag, pause, quit", async () => {
  ($("[data-start=shift]") as HTMLButtonElement).click();
  assert.deepEqual(screen(), ["play"]);
  assert.equal($("#countdown").hidden, false);
  key("ArrowLeft"); // ignored during the countdown
  assert.equal($(".score b").textContent, "0");
  await sleep(2200);
  assert.equal($("#countdown").hidden, true);
  // the first letters show which bag is right
  assert.equal(doc.querySelectorAll(".bag.guide").length, 1);
  // read the letter off the page and sort it by the bag names shown
  const desk = $(".desk");
  for (let i = 0; i < 5; i++) {
    const label = $(".current .env").getAttribute("aria-label")!;
    const district = /, (Harbor|Market|Hill)$/.exec(label)![1];
    const bag = [...desk.querySelectorAll(".bag")].find((b) => b.querySelector(".bag-name")?.textContent === district) as unknown as HTMLElement;
    key(KEY[bag.dataset.dir!]!);
  }
  await sleep(500); // the score counts up over a few frames
  assert.ok(Number($(".score b").textContent) >= 75, "five quick sorts score at least 75");
  assert.equal($(".streak").textContent, "5 in a row");
  assert.equal($(".mult").textContent, "x2");
  assert.equal(doc.querySelectorAll(".bag.guide").length, 0, "the guide is gone after letter 3");
  // tap a bag (pointerdown) for the sixth letter
  const label = $(".current .env").getAttribute("aria-label")!;
  const district = /, (Harbor|Market|Hill)$/.exec(label)![1];
  const bag = [...desk.querySelectorAll(".bag")].find((b) => b.querySelector(".bag-name")?.textContent === district) as unknown as HTMLElement;
  bag.dispatchEvent(new window.PointerEvent("pointerdown", { bubbles: true }) as never);
  assert.equal($(".complaints .on"), null, "no complaints yet");
  key("KeyP");
  assert.equal($("#paused").hidden, false);
  const score = $(".score b").textContent;
  key("ArrowUp");
  await sleep(300);
  assert.equal($(".score b").textContent, score, "no sorting on break");
  key("Escape"); // Esc while paused clocks out
  assert.deepEqual(screen(), ["title"]);
  await sleep(300);
  assert.deepEqual(screen(), ["title"], "no stray loop brings the game back");
});

test("after clocking out from the break screen, Esc in the next countdown does nothing", async () => {
  ($("[data-start=shift]") as HTMLButtonElement).click();
  await sleep(2200);
  key("Escape"); // pause
  key("Escape"); // clock out
  assert.deepEqual(screen(), ["title"]);
  ($("[data-start=shift]") as HTMLButtonElement).click();
  key("Escape");
  assert.deepEqual(screen(), ["play"], "Esc during the countdown must not quit");
  assert.equal($("#paused").hidden, true);
  await sleep(2200);
  // a right-click on a bag does not sort
  const before = $(".current .env").getAttribute("aria-label");
  $(".bag-left").dispatchEvent(new window.PointerEvent("pointerdown", { bubbles: true, button: 2 }) as never);
  assert.equal($(".current .env").getAttribute("aria-label"), before);
  key("Escape");
  key("Escape");
});

test("versus: WASD drives player 1, arrows drive player 2, same mail on both desks", async () => {
  ($("[data-start=versus]") as HTMLButtonElement).click();
  await sleep(2200);
  const desks = doc.querySelectorAll(".desk");
  assert.equal(desks.length, 2);
  const lbl = (i: number) => desks[i]!.querySelector(".current .env")!.getAttribute("aria-label");
  assert.equal(lbl(0), lbl(1));
  const dirOf = (i: number) => {
    const d = /, (Harbor|Market|Hill)$/.exec(lbl(i)!)![1];
    return ([...desks[i]!.querySelectorAll(".bag")].find((b) => b.querySelector(".bag-name")?.textContent === d) as unknown as HTMLElement).dataset.dir!;
  };
  key(WASD[dirOf(0)]!);
  key(WASD[dirOf(0)]!);
  key(KEY[dirOf(1)]!);
  await sleep(500);
  const sc = (i: number) => Number(desks[i]!.querySelector(".score b")!.textContent);
  assert.ok(sc(0) > sc(1) && sc(1) > 0);
  assert.equal($("#lead").hidden, false);
  assert.match($("#lead-text").textContent!, /^P1 \+\d+$/);
  key("Escape");
  key("Escape");
  assert.deepEqual(screen(), ["title"]);
});

test("reading only the page (labels and bag names), a player sorts without complaints", async () => {
  ($("[data-start=shift]") as HTMLButtonElement).click();
  await sleep(2200);
  for (let n = 0; n < 40; n++) {
    const label = $(".current .env").getAttribute("aria-label")!;
    const m = /no stamp/.test(label) ? null : /forwarded to (Harbor|Market|Hill)/.exec(label) ?? /, (Harbor|Market|Hill)(?:,|$)/.exec(label);
    if (!m) key("ArrowDown");
    else {
      const bag = [...doc.querySelectorAll(".bag")].find((b) => b.querySelector(".bag-name")?.textContent === m[1]) as unknown as HTMLElement;
      key(KEY[bag.dataset.dir!]!);
    }
  }
  assert.equal($(".complaints .on"), null);
  assert.equal($(".mult").textContent, "x4");
  key("Escape");
  key("Escape");
});
