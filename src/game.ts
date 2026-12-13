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
export const THANKS_STREAK = 10;

// The hour (0 = 9 AM) when each new kind of mail starts to show up.
export const UNLOCK = {
  unstamped: 1, // 10 AM: no stamp, send it back with Down
  routeChange: 3, // noon: the bags swap places every hour
  forwarded: 4, // 1 PM: crossed-out district, sort to the handwritten one
  express: 5, // 2 PM: red-striped, worth double, less time
} as const;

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

// Bag layout for an hour. Same seed, same hour, same layout. Always differs from the
// previous hour once route changes start.
export function binsFor(seed: number, hour: number): Record<Bin, District> {
  if (hour < UNLOCK.routeChange) return { ...START_BINS };
  const prev = binsFor(seed, hour - 1);
  const r = rng(mix(seed, hour, 2));
  for (let tries = 0; tries < 20; tries++) {
    const order = [...DISTRICTS];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const next = { left: order[0]!, up: order[1]!, right: order[2]! };
    if (BINS.some((b) => next[b] !== prev[b])) return next;
  }
  return { left: prev.up, up: prev.right, right: prev.left };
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
  if (g.over) return [];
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
    const toLate = g.letter.patience - g.letterAge;
    const toHour = (g.hour + 1) * HOUR_MS - g.t;
    const d = Math.min(dt, toLate, toHour);
    g.t += d;
    g.letterAge += d;
    dt -= d;
    if (g.letterAge >= g.letter.patience) {
      const letter = g.letter;
      events.push({ type: "late", letter, expected: correctDir(g, letter) });
      complain(g, events);
      if (!g.over) deal(g);
    }
    if (!g.over && g.t >= (g.hour + 1) * HOUR_MS) {
      if (g.hour + 1 >= HOURS) {
        g.over = true;
        g.overReason = "five";
        events.push({ type: "over" });
        break;
      }
      g.hour++;
      events.push({ type: "hour", hour: g.hour });
      const next = binsFor(g.seed, g.hour);
      if (BINS.some((b) => next[b] !== g.bins[b])) {
        g.bins = next;
        events.push({ type: "routeChange", hour: g.hour });
        // Give the player a fair moment to read the new bags.
        g.letterAge = Math.min(g.letterAge, g.letter.patience * 0.4);
      }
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
  return `${h > 12 ? h - 12 : h} ${h >= 12 ? "PM" : "AM"}`;
}
