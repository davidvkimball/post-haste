// Rules tests plus scripted full shifts (a perfect sorter, a careless one, an idle one).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BINS, DISTRICTS, HOURS, HOUR_MS, MAX_COMPLAINTS, SHIFT_MS, UNLOCK,
  binsFor, clockLabel, nextRank, THANKS_STREAK, layout, routeSlot, FREEZE_MS, hourName, correctDir, dailySeed, makeLetter, multiplier, newGame, patienceFor, rank, sort, step, target,
  type Dir, type Game, type GameEvent,
} from "../src/game.ts";

function play(seed: number, pick: (g: Game, n: number) => Dir | null, think = 600) {
  const g = newGame(seed);
  const events: GameEvent[] = [];
  let n = 0;
  while (!g.over && n < 5000) {
    events.push(...step(g, think));
    if (g.over) break;
    if (g.freeze > 0) events.push(...step(g, g.freeze)); // wait for the bags to settle, as a player would
    if (g.over) break;
    const d = pick(g, n++);
    if (d) events.push(...sort(g, d));
  }
  return { g, events };
}

test("same seed deals the same letters; letters do not depend on how fast you play", () => {
  for (let i = 0; i < 50; i++) assert.deepEqual(makeLetter(7, i, 3), makeLetter(7, i, 3));
  const a = play(99, (g) => correctDir(g), 500).g;
  const b = play(99, (g) => correctDir(g), 900).g;
  // letter 10 dealt at different times of day can differ only in hour-gated features
  const la = makeLetter(99, 10, 0), lb = makeLetter(99, 10, 6);
  assert.equal(la.district, lb.district);
  assert.equal(la.name, lb.name);
  assert.ok(a.sorted > b.sorted);
});

test("early mail is plain; each kind unlocks at its hour", () => {
  for (let i = 0; i < 300; i++) {
    const l = makeLetter(5, i, 0);
    assert.ok(l.stamp && !l.forwardTo && !l.express);
  }
  const count = (hour: number, f: (l: ReturnType<typeof makeLetter>) => boolean) =>
    Array.from({ length: 400 }, (_, i) => makeLetter(5, i + 3, hour)).filter(f).length;
  assert.equal(count(UNLOCK.unstamped - 1, (l) => !l.stamp), 0);
  assert.ok(count(UNLOCK.unstamped, (l) => !l.stamp) > 30);
  assert.equal(count(UNLOCK.forwarded - 1, (l) => !!l.forwardTo), 0);
  assert.ok(count(UNLOCK.forwarded, (l) => !!l.forwardTo) > 40);
  assert.equal(count(UNLOCK.express - 1, (l) => l.express), 0);
  assert.ok(count(UNLOCK.express, (l) => l.express) > 25);
  // forwarded mail never forwards to its own district; unstamped mail is never also express
  for (let i = 0; i < 400; i++) {
    const l = makeLetter(11, i, 7);
    if (l.forwardTo) assert.notEqual(l.forwardTo, l.district);
    if (!l.stamp) assert.ok(!l.express && !l.forwardTo);
  }
});

test("target: unstamped goes back, forwarded follows the handwriting", () => {
  const l = makeLetter(1, 0, 0);
  assert.equal(target({ ...l, stamp: false }), "return");
  assert.equal(target({ ...l, district: "hill", forwardTo: "harbor" }), "harbor");
  assert.equal(target({ ...l, district: "market", forwardTo: null }), "market");
  const g = newGame(1);
  assert.equal(correctDir(g, { ...l, stamp: false }), "down");
  assert.equal(correctDir(g, { ...l, district: "harbor", forwardTo: null }), "left");
});

test("bags stay put until 11 AM, then move every hour, then faster in the rush; every move is a real change", () => {
  for (const seed of [1, 2, 3, 4242, 0xffffffff]) {
    for (let h = 0; h < UNLOCK.routeChange; h++) assert.deepEqual(binsFor(seed, h), { left: "harbor", up: "market", right: "hill" });
    const total = routeSlot(SHIFT_MS - 1);
    for (let k = 1; k <= total; k++) {
      const now = layout(seed, k), prev = layout(seed, k - 1);
      assert.deepEqual(BINS.map((b) => now[b]).sort(), [...DISTRICTS].sort());
      assert.ok(BINS.some((b) => now[b] !== prev[b]), `seed ${seed} move ${k} unchanged`);
    }
  }
  // 11 AM, noon, 1 PM hourly (3); 2 PM hourly + 1; 3 PM hourly + 2; 4 PM hourly + 3
  assert.equal(routeSlot(SHIFT_MS - 1), 3 + 2 + 3 + 4);
  assert.equal(routeSlot(SHIFT_MS), routeSlot(SHIFT_MS - 1), "no moves at 5 PM");
  assert.equal(routeSlot(SHIFT_MS * 3), routeSlot(SHIFT_MS - 1));
  assert.equal(routeSlot(UNLOCK.routeChange * HOUR_MS - 1), 0);
  assert.equal(routeSlot(UNLOCK.routeChange * HOUR_MS), 1);
  assert.equal(routeSlot(7 * HOUR_MS + 2999), routeSlot(7 * HOUR_MS));
  assert.equal(routeSlot(7 * HOUR_MS + 3000), routeSlot(7 * HOUR_MS) + 1);
});

test("a move pauses sorting briefly and the letter timer waits", () => {
  const g = newGame(5);
  // play perfectly up to just before 11 AM
  while (g.t < UNLOCK.routeChange * HOUR_MS - 300) { step(g, 250); if (g.freeze === 0) sort(g, correctDir(g)); }
  const ev = step(g, 400);
  assert.ok(ev.some((e) => e.type === "routeChange" && !e.rush));
  assert.ok(g.freeze > 0 && g.freeze <= FREEZE_MS);
  const age = g.letterAge;
  assert.deepEqual(sort(g, correctDir(g)), [], "no sorting during the freeze");
  step(g, g.freeze);
  assert.equal(g.freeze, 0);
  assert.equal(g.letterAge, age, "the letter timer waited");
  assert.equal(sort(g, correctDir(g))[0]!.type, "sorted");
  // in the rush, moves come inside the hour, with a shorter freeze
  const r = newGame(5);
  const evs: GameEvent[] = [];
  while (r.t < 7 * HOUR_MS + 3500 && !r.over) { evs.push(...step(r, 200)); if (r.freeze === 0) sort(r, correctDir(r)); }
  const rush = evs.filter((e) => e.type === "routeChange" && e.rush);
  assert.equal(rush.length, 1 + 2 + 1, "2 PM: 1, 3 PM: 2, 4 PM so far: 1");
});

test("a perfect sorter works the whole day to 5 PM with no complaints and climbs to x4", () => {
  for (const seed of [1, 77, 2026, dailySeed(new Date(2026, 11, 12))]) {
    const { g, events } = play(seed, (g) => correctDir(g), 650);
    assert.equal(g.overReason, "five");
    assert.equal(g.complaints, 0);
    assert.equal(g.t, SHIFT_MS);
    assert.equal(clockLabel(g), "5:00 PM");
    assert.ok(g.sorted > 100, `sorted ${g.sorted}`);
    assert.equal(g.bestStreak, g.sorted);
    assert.equal(events.filter((e) => e.type === "hour").length, HOURS - 1);
    assert.ok(events.filter((e) => e.type === "routeChange").length >= HOURS - UNLOCK.routeChange);
    // every kind of mail showed up
    const letters = events.filter((e) => e.type === "sorted").map((e) => e.letter!);
    assert.ok(letters.some((l) => !l.stamp) && letters.some((l) => l.forwardTo) && letters.some((l) => l.express));
    assert.ok(g.score > 5000, `score ${g.score}`);
    assert.equal(g.sheet.reduce((a, h) => a + h.sorted, 0), g.sorted);
    assert.ok(g.sheet.every((h) => h.sorted > 0));
  }
});

test("a player who ignores the new rules is sent home on the fifth complaint", () => {
  // always sorts by the printed district, never returns or follows forwarding
  const { g, events } = play(3, (g, n) => n % 4 === 0 ? "down" : (g.letter.stamp ? (BINS.find((b) => g.bins[b] === g.letter.district) as Dir) : "left"), 600);
  assert.equal(g.overReason, "complaints");
  assert.equal(g.complaints, MAX_COMPLAINTS);
  assert.ok(g.t < SHIFT_MS);
  assert.equal(events.filter((e) => e.type === "over").length, 1);
  assert.deepEqual(sort(g, "left"), [], "no sorting after the shift ends");
  assert.deepEqual(step(g, 1000), []);
});

test("an idle player gets a complaint each time a letter waits too long", () => {
  const g = newGame(8);
  const ev = step(g, patienceFor(0) - 1);
  assert.equal(ev.length, 0);
  const ev2 = step(g, 1);
  assert.equal(ev2[0]!.type, "late");
  assert.equal(g.complaints, 1);
  assert.equal(g.letter.index, 1);
  step(g, 60_000);
  assert.ok(g.over && g.overReason === "complaints");
});

test("wrong bag: complaint, streak reset, next letter dealt", () => {
  const g = newGame(12);
  for (let i = 0; i < 6; i++) sort(g, correctDir(g));
  assert.equal(g.streak, 6);
  assert.equal(multiplier(g.streak), 2);
  const wrong = (["left", "up", "right", "down"] as Dir[]).find((d) => d !== correctDir(g))!;
  const before = g.letter.index;
  const ev = sort(g, wrong);
  assert.equal(ev[0]!.type, "wrong");
  assert.equal(ev[0]!.expected !== wrong, true);
  assert.equal(g.streak, 0);
  assert.equal(g.complaints, 1);
  assert.equal(g.letter.index, before + 1);
});

test("an 8-letter streak clears one complaint with a thank-you note", () => {
  const g = newGame(31);
  const wrong = (["left", "up", "right", "down"] as Dir[]).find((d) => d !== correctDir(g))!;
  sort(g, wrong);
  assert.equal(g.complaints, 1);
  const ev: GameEvent[] = [];
  for (let i = 0; i < THANKS_STREAK; i++) ev.push(...sort(g, correctDir(g)));
  assert.equal(g.complaints, 0);
  assert.equal(ev.filter((e) => e.type === "thanks").length, 1);
  for (let i = 0; i < THANKS_STREAK; i++) ev.push(...sort(g, correctDir(g)));
  assert.equal(ev.filter((e) => e.type === "thanks").length, 1, "no note when there is nothing to clear");
});

test("scoring: speed bonus, multiplier caps at x4, express pays double", () => {
  assert.deepEqual([0, 4, 5, 10, 15, 99].map(multiplier), [1, 1, 2, 3, 4, 4]);
  const g = newGame(4);
  const ev = sort(g, correctDir(g));
  assert.equal(ev[0]!.points, 15); // instant sort: 10 + full 5 bonus, x1
  const g2 = newGame(4);
  step(g2, g2.letter.patience - 1);
  assert.equal(sort(g2, correctDir(g2))[0]!.points, 11);
  const g3 = newGame(4);
  g3.letter = { ...g3.letter, express: true };
  assert.equal(sort(g3, correctDir(g3))[0]!.points, 30);
});

test("a big time step is split, so no hour or late letter is skipped", () => {
  const g = newGame(21);
  const ev = step(g, HOUR_MS * 2 + 10);
  assert.ok(ev.filter((e) => e.type === "late").length >= 5 || g.over);
});

test("patience shrinks through the day; ranks and daily seeds behave", () => {
  assert.equal(patienceFor(0), 4200);
  assert.equal(patienceFor(HOURS - 1), 2100);
  for (let h = 1; h < HOURS; h++) assert.ok(patienceFor(h) < patienceFor(h - 1));
  assert.equal(hourName(3), "Noon");
  assert.equal(hourName(7), "4 PM");
  assert.equal(rank(0), "First Day");
  assert.deepEqual(nextRank(0), { name: "New Sorter", need: 500 });
  assert.deepEqual(nextRank(4999), { name: "Head of Sorting", need: 1 });
  assert.equal(nextRank(8000), null);
  assert.equal(rank(99999), "Postmaster General");
  assert.equal(dailySeed(new Date(2026, 11, 12, 1)), dailySeed(new Date(2026, 11, 12, 23)));
  assert.notEqual(dailySeed(new Date(2026, 11, 12)), dailySeed(new Date(2026, 11, 13)));
});
