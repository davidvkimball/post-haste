// Post Haste: pure game rules. No DOM here, so tests can drive whole shifts.
// The clock runs 9 AM to 5 PM; each in-game hour is HOUR_MS of real time.

export type District = "harbor" | "market" | "hill";
export type Bin = "left" | "up" | "right";
export type Dir = Bin | "down";

export const DISTRICTS: District[] = ["harbor", "market", "hill"];
export const BINS: Bin[] = ["left", "up", "right"];
export const HOURS = 8;
export const HOUR_MS = 12_000;
export const SHIFT_MS = HOURS * HOUR_MS;
export const MAX_COMPLAINTS = 5;
// Every THANKS_STREAK letters in a row brings a thank-you note that clears one complaint.
export const THANKS_STREAK = 8;

// The hour (0 = 9 AM) when each new kind of mail starts to show up.
export const UNLOCK = {
  unstamped: 1, // 10 AM: no stamp, send it back with Down
  routeChange: 2, // 11 AM: the bags swap places every hour
  forwarded: 3, // noon: crossed-out district, sort to the handwritten one
  express: 4, // 1 PM: red-striped, worth double, less time
  rush: 5, // 2 PM: the bags move inside the hour too, faster each hour
} as const;

// Afternoon rush: how often the bags move within each hour (ms). 2 PM every 6 s,
// 3 PM every 4 s, 4 PM every 3 s.
export const RUSH_EVERY: Record<number, number> = { 5: 6000, 6: 4000, 7: 3000 };
// After the bags move, sorting pauses briefly (and the letter's timer waits) so
// the player can see where each bag went.
export const FREEZE_MS = 600;
export const RUSH_FREEZE_MS = 300;

export const DISTRICT_NAME: Record<District, string> = {
  harbor: "Harbor",
  market: "Market",
  hill: "Hill",
};

const FIRST = ["Ada", "Bo", "Cyril", "Dot", "Edie", "Flo", "Gus", "Hal", "Ines", "June", "Kit", "Lou", "Mae", "Ned", "Opal", "Pip", "Rue", "Sid", "Tess", "Vi", "Wes", "Zora"];
const LAST = ["Abbott", "Birch", "Crane", "Dunn", "Ellery", "Finch", "Gale", "Holm", "Ivey", "Jory", "Keel", "Lark", "Moss", "Nye", "Orr", "Pike", "Quill", "Reed", "Sloan", "Tolle", "Vance", "Wren"];
const STREET: Record<District, string[]> = {
  harbor: ["Pier Rd", "Tide Ln", "Gull St", "Anchor Way", "Net Row"],
  market: ["Stall St", "Baker Ln", "Scale Ave", "Till Row", "Plum Ct"],
  hill: ["Summit Dr", "Ridge Rd", "Pine Ln", "Lookout Way", "Crest St"],
};

export interface Letter {
  index: number;
  district: District; // printed address
  forwardTo: District | null; // handwritten forwarding district
  stamp: boolean;
  express: boolean;
  name: string;
  street: string;
  number: number;
  patience: number; // ms before it is a complaint
}

export type Outcome = "sorted" | "wrong" | "late";

export interface GameEvent {
  type: "sorted" | "wrong" | "late" | "hour" | "routeChange" | "thanks" | "over";
  rush?: boolean;
  letter?: Letter;
  points?: number;
  hour?: number;
  expected?: Dir;
  got?: Dir;
}

export interface Game {
  seed: number;
  t: number; // elapsed ms
  hour: number; // 0..HOURS-1
  bins: Record<Bin, District>;
  letter: Letter;
  letterAge: number; // ms the current letter has been in the slot
  dealt: number; // letters dealt so far (index of the next one)
  score: number;
  streak: number;
  bestStreak: number;
  sorted: number;
  complaints: number;
  over: boolean;
  overReason: "five" | "complaints" | null;
  slot: number; // how many times the bags have moved
  freeze: number; // ms left of the pause after the bags move
  cleared: number; // complaints cleared by thank-you notes
  sheet: { sorted: number; complaints: number }[]; // per hour, for the day sheet
}

// mulberry32: small, fast, deterministic.
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(seed: number, n: number, salt: number): number {
  let h = (seed ^ Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca77)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}

export function dailySeed(date: Date): number {
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  let h = 2166136261;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export function patienceFor(hour: number): number {
  // 4.2 s at 9 AM down to 2.1 s at 4 PM.
  return Math.round(4200 - (2100 * Math.min(hour, HOURS - 1)) / (HOURS - 1));
}

// Letter k depends only on the seed, k and the hour, so two players on the same seed
// see the same mail in the same order at the same time of day.
export function makeLetter(seed: number, index: number, hour: number): Letter {
  const r = rng(mix(seed, index, 1));
  const district = DISTRICTS[Math.floor(r() * 3)]!;
  const rStamp = r();
  const rFwd = r();
  const fwdPick = r();
  const rExp = r();
  const name = `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}`;
  const streets = STREET[district];
  const street = streets[Math.floor(r() * streets.length)]!;
  const number = 1 + Math.floor(r() * 98);
  const stamp = !(hour >= UNLOCK.unstamped && index > 2 && rStamp < 0.18);
  let forwardTo: District | null = null;
  if (stamp && hour >= UNLOCK.forwarded && rFwd < 0.24) {
    const others = DISTRICTS.filter((d) => d !== district);
    forwardTo = others[fwdPick < 0.5 ? 0 : 1]!;
  }
  const express = stamp && hour >= UNLOCK.express && rExp < 0.16;
  const base = patienceFor(hour);
  return {
    index,
    district,
    forwardTo,
    stamp,
    express,
    name,
    street,
    number,
    patience: Math.round(express ? base * 0.75 : base),
  };
}

export const START_BINS: Record<Bin, District> = { left: "harbor", up: "market", right: "hill" };

// How many times the bags have moved by time t (ms since 9 AM).
export function routeSlot(t: number): number {
  t = Math.min(t, SHIFT_MS - 1); // no moves at or after 5 PM
  const h = Math.min(HOURS - 1, Math.floor(t / HOUR_MS));
  let slot = 0;
  for (let hh = UNLOCK.routeChange; hh <= h; hh++) {
    slot++; // the hourly move
    const every = RUSH_EVERY[hh];
    if (every) slot += hh < h ? Math.ceil(HOUR_MS / every) - 1 : Math.floor((t - hh * HOUR_MS) / every);
  }
  return slot;
}

// Bag layout after the bags have moved `slot` times. Same seed, same layout, and
// never the same as the layout before it.
export function layout(seed: number, slot: number): Record<Bin, District> {
  let bins = { ...START_BINS };
  for (let k = 1; k <= slot; k++) {
    const prev = bins;
    const r = rng(mix(seed, k, 2));
    let next: Record<Bin, District> | null = null;
    for (let tries = 0; tries < 20 && !next; tries++) {
      const order = [...DISTRICTS];
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
      const cand = { left: order[0]!, up: order[1]!, right: order[2]! };
      if (BINS.some((b) => cand[b] !== prev[b])) next = cand;
    }
    bins = next ?? { left: prev.up, up: prev.right, right: prev.left };
  }
  return bins;
}

// Layout at the start of an hour.
export function binsFor(seed: number, hour: number): Record<Bin, District> {
  return layout(seed, routeSlot(hour * HOUR_MS));
}

export function target(letter: Letter): District | "return" {
  if (!letter.stamp) return "return";
  return letter.forwardTo ?? letter.district;
}

export function correctDir(g: Game, letter: Letter = g.letter): Dir {
  const t = target(letter);
  if (t === "return") return "down";
  return BINS.find((b) => g.bins[b] === t)!;
}

export function multiplier(streak: number): number {
  return Math.min(4, 1 + Math.floor(streak / 5));
}

export function newGame(seed: number): Game {
  return {
    seed: seed >>> 0,
    t: 0,
    hour: 0,
    bins: binsFor(seed >>> 0, 0),
    letter: makeLetter(seed >>> 0, 0, 0),
    letterAge: 0,
    dealt: 1,
    score: 0,
    streak: 0,
    bestStreak: 0,
    sorted: 0,
    complaints: 0,
    over: false,
    overReason: null,
    sheet: Array.from({ length: HOURS }, () => ({ sorted: 0, complaints: 0 })),
    slot: 0,
    freeze: 0,
    cleared: 0,
  };
}

function deal(g: Game): void {
  g.letter = makeLetter(g.seed, g.dealt, g.hour);
  g.dealt++;
  g.letterAge = 0;
}

function complain(g: Game, events: GameEvent[]): void {
  g.complaints++;
  g.sheet[g.hour]!.complaints++;
  g.streak = 0;
  if (g.complaints >= MAX_COMPLAINTS) {
    g.over = true;
    g.overReason = "complaints";
    events.push({ type: "over" });
  }
}

export function sort(g: Game, dir: Dir): GameEvent[] {
  if (g.over || g.freeze > 0) return [];
  const events: GameEvent[] = [];
  const letter = g.letter;
  const expected = correctDir(g, letter);
  if (dir === expected) {
    g.streak++;
    g.bestStreak = Math.max(g.bestStreak, g.streak);
    g.sorted++;
    g.sheet[g.hour]!.sorted++;
    const left = Math.max(0, 1 - g.letterAge / letter.patience);
    const points = (10 + Math.ceil(left * 5)) * multiplier(g.streak - 1) * (letter.express ? 2 : 1);
    g.score += points;
    events.push({ type: "sorted", letter, points, got: dir });
    if (g.streak % THANKS_STREAK === 0 && g.complaints > 0) {
      g.complaints--;
      g.cleared++;
      events.push({ type: "thanks" });
    }
  } else {
    events.push({ type: "wrong", letter, expected, got: dir });
    complain(g, events);
  }
  if (!g.over) deal(g);
  return events;
}

// Advance the clock by dt ms. Large steps are split so no event is skipped.
export function step(g: Game, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  while (dt > 0 && !g.over) {
    const hourEnd = (g.hour + 1) * HOUR_MS;
    const every = RUSH_EVERY[g.hour];
    const hourStart = g.hour * HOUR_MS;
    const nextMove = every ? hourStart + (Math.floor((g.t - hourStart) / every) + 1) * every : Infinity;
    const toLate = g.freeze > 0 ? Infinity : g.letter.patience - g.letterAge;
    const d = Math.min(dt, toLate, hourEnd - g.t, nextMove - g.t, g.freeze > 0 ? g.freeze : Infinity);
    g.t += d;
    dt -= d;
    // snap to boundaries so float error never skips one
    if (Math.abs(g.t - hourEnd) < 1e-6) g.t = hourEnd;
    if (Math.abs(g.t - nextMove) < 1e-6) g.t = nextMove;
    if (g.freeze > 0) g.freeze = Math.max(0, g.freeze - d);
    else g.letterAge += d;
    if (g.freeze === 0 && g.letterAge >= g.letter.patience) {
      const letter = g.letter;
      events.push({ type: "late", letter, expected: correctDir(g, letter) });
      complain(g, events);
      if (!g.over) deal(g);
    }
    if (g.over) break;
    if (g.t >= hourEnd) {
      if (g.hour + 1 >= HOURS) {
        g.over = true;
        g.overReason = "five";
        events.push({ type: "over" });
        break;
      }
      g.hour++;
      events.push({ type: "hour", hour: g.hour });
    }
    const slot = routeSlot(g.t);
    if (slot !== g.slot) {
      g.slot = slot;
      g.bins = layout(g.seed, slot);
      const rush = g.t % HOUR_MS !== 0;
      events.push({ type: "routeChange", hour: g.hour, rush });
      g.freeze = rush ? RUSH_FREEZE_MS : FREEZE_MS;
      // Give the player a fair moment to read the new bags.
      g.letterAge = Math.min(g.letterAge, g.letter.patience * 0.4);
    }
  }
  return events;
}

export function clockLabel(g: Game): string {
  const mins = Math.floor((g.t / HOUR_MS) * 60);
  const h24 = 9 + Math.floor(mins / 60);
  const m = mins % 60;
  const h12 = h24 > 12 ? h24 - 12 : h24;
  return `${h12}:${String(m).padStart(2, "0")} ${h24 >= 12 ? "PM" : "AM"}`;
}

export const RANKS: [number, string][] = [
  [8000, "Postmaster General"],
  [5000, "Head of Sorting"],
  [3000, "Route Captain"],
  [1500, "Steady Hand"],
  [500, "New Sorter"],
  [0, "First Day"],
];

export function rank(score: number): string {
  return RANKS.find(([min]) => score >= min)![1];
}

// Points still needed for the next rank, or null at the top.
export function nextRank(score: number): { name: string; need: number } | null {
  const up = [...RANKS].reverse().find(([min]) => min > score);
  return up ? { name: up[1], need: up[0] - score } : null;
}

export function hourName(hour: number): string {
  const h = 9 + hour;
  if (h === 12) return "Noon";
  return `${h > 12 ? h - 12 : h} ${h >= 12 ? "PM" : "AM"}`;
}
