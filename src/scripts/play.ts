import {
  BINS,
  DISTRICT_NAME,
  HOUR_MS,
  MAX_COMPLAINTS,
  SHIFT_MS,
  UNLOCK,
  clockLabel,
  correctDir,
  dailySeed,
  hourName,
  multiplier,
  newGame,
  rank,
  nextRank,
  HOURS,
  sort,
  step,
  type Bin,
  type Dir,
  type District,
  type Game,
  type GameEvent,
  type Letter,
} from "../game.ts";
import { sfx, unlockAudio, setMuted, isMuted } from "../audio.ts";

type Mode = "shift" | "daily" | "versus";

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;

const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage blocked: play on without saving */
    }
  },
};

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

const SHAPE: Record<District, string> = {
  harbor: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/></svg>',
  market: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="2.5" width="15" height="15"/></svg>',
  hill: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2 L18.5 17.5 H1.5 Z"/></svg>',
};

const ARROW: Record<Dir, string> = { left: "←", up: "↑", right: "→", down: "↓" };

function letterHTML(l: Letter, cls = ""): string {
  const dname = DISTRICT_NAME[l.district];
  const stamp = l.stamp
    ? `<span class="stamp" aria-hidden="true"><span class="stamp-art"></span><span class="stamp-val">2c</span></span>`
    : `<span class="stamp none">No stamp</span>`;
  const fwd = l.forwardTo
    ? `<span class="fwd d-${l.forwardTo}">moved to ${DISTRICT_NAME[l.forwardTo]} <i class="shape">${SHAPE[l.forwardTo]}</i></span>`
    : "";
  const label = [
    `Letter to ${l.name}, ${l.number} ${l.street}, ${dname}`,
    l.forwardTo ? `, forwarded to ${DISTRICT_NAME[l.forwardTo]}` : "",
    l.stamp ? "" : ", no stamp",
    l.express ? ", express" : "",
  ].join("");
  return `<div class="env ${cls} ${l.express ? "express" : ""}" role="img" aria-label="${label}">
    ${l.express ? '<span class="exp-tag">Express</span>' : ""}
    ${stamp}
    <span class="postmark" aria-hidden="true">PH</span>
    <span class="addr">
      <span class="to">${l.name}</span>
      <span class="street">${l.number} ${l.street}</span>
      <span class="district d-${l.district} ${l.forwardTo ? "struck" : ""}"><i class="shape">${SHAPE[l.district]}</i>${dname}</span>
      ${fwd}
    </span>
  </div>`;
}

interface Keys {
  left: string[];
  up: string[];
  right: string[];
  down: string[];
}

const SOLO_KEYS: Keys = {
  left: ["ArrowLeft", "KeyA"],
  up: ["ArrowUp", "KeyW"],
  right: ["ArrowRight", "KeyD"],
  down: ["ArrowDown", "KeyS"],
};
const P1_KEYS: Keys = { left: ["KeyA"], up: ["KeyW"], right: ["KeyD"], down: ["KeyS"] };
const P2_KEYS: Keys = { left: ["ArrowLeft"], up: ["ArrowUp"], right: ["ArrowRight"], down: ["ArrowDown"] };

class Desk {
  el: HTMLElement;
  g: Game;
  onSort: (dir: Dir) => void;
  private shownIndex = -1;
  private popTimer = 0;
  private delivered: Record<District, number> = { harbor: 0, market: 0, hill: 0 };
  private keyHint: Record<Dir, string>;

  constructor(root: HTMLElement, g: Game, label: string | null, hints: Record<Dir, string>, onSort: (dir: Dir) => void) {
    this.g = g;
    this.onSort = onSort;
    this.keyHint = hints;
    this.el = document.createElement("section");
    this.el.className = "desk";
    if (label) this.el.setAttribute("aria-label", label);
    this.el.innerHTML = `
      ${label ? `<h2 class="desk-name">${label}</h2>` : ""}
      <div class="meter">
        <span class="clock"></span>
        <span class="score"><b>0</b> pts</span>
        <span class="mult">x1</span>
        <span class="complaints" role="img" aria-label="Complaints: 0 of 5"></span>
      </div>
      <div class="sorter">
        ${BINS.map((b) => `<button class="bag bag-${b}" data-dir="${b}" type="button"><span class="bag-fill" aria-hidden="true"></span><span class="bag-shape"></span><span class="bag-name"></span><kbd>${hints[b]}</kbd><span class="bag-count" aria-hidden="true"></span></button>`).join("")}
        <div class="slot" aria-live="polite">
          <div class="current-wrap">
            <div class="current"></div>
            <div class="fuse"><span></span></div>
          </div>
          <div class="pop" aria-hidden="true"></div>
        </div>
        <button class="bag bag-down tray" data-dir="down" type="button"><span class="bag-name">Return to sender</span><kbd>${hints.down}</kbd></button>
      </div>
      <p class="banner" role="status"></p>`;
    root.appendChild(this.el);
    this.el.querySelectorAll<HTMLButtonElement>(".bag").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        this.onSort(btn.dataset.dir as Dir);
      });
      btn.addEventListener("click", (e) => {
        // Keyboard activation (Enter/Space) arrives as a click with detail 0.
        if ((e as MouseEvent).detail === 0) this.onSort(btn.dataset.dir as Dir);
      });
    });
    this.addSwipe();
    this.renderBins();
    this.render();
  }

  private addSwipe(): void {
    const slot = $(".slot", this.el);
    let start: { x: number; y: number; id: number } | null = null;
    slot.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    slot.addEventListener("pointerup", (e) => {
      if (!start || start.id !== e.pointerId) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      start = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 28) return;
      const dir: Dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : dy < 0 ? "up" : "down";
      this.onSort(dir);
    });
    slot.addEventListener("pointercancel", () => (start = null));
  }

  renderBins(): void {
    for (const b of BINS) {
      const d = this.g.bins[b];
      const btn = $(`.bag-${b}`, this.el);
      btn.className = `bag bag-${b} d-${d}`;
      $(".bag-shape", btn).innerHTML = SHAPE[d];
      $(".bag-name", btn).textContent = DISTRICT_NAME[d];
      btn.setAttribute("aria-label", `${DISTRICT_NAME[d]} bag, key ${this.keyHint[b]}`);
    }
    this.renderFill();
  }

  private renderFill(): void {
    for (const b of BINS) {
      const d = this.g.bins[b];
      const btn = $(`.bag-${b}`, this.el);
      const n = this.delivered[d];
      btn.style.setProperty("--fill", String(Math.min(1, n / 40)));
      $(".bag-count", btn).textContent = n ? `${n} in the bag` : "";
    }
    $(".tray", this.el).setAttribute("aria-label", `Return to sender, key ${this.keyHint.down}`);
  }

  render(): void {
    const g = this.g;
    $(".clock", this.el).textContent = clockLabel(g);
    $(".score b", this.el).textContent = String(g.score);
    const m = multiplier(g.streak);
    const mult = $(".mult", this.el);
    mult.textContent = `x${m}`;
    mult.dataset.level = String(m);
    const c = $(".complaints", this.el);
    if (c.dataset.n !== String(g.complaints)) {
      c.dataset.n = String(g.complaints);
      c.innerHTML = Array.from({ length: MAX_COMPLAINTS }, (_, i) => `<i class="${i < g.complaints ? "on" : ""}"></i>`).join("");
      c.setAttribute("aria-label", `Complaints: ${g.complaints} of ${MAX_COMPLAINTS}`);
    }
    if (g.letter.index !== this.shownIndex) {
      this.shownIndex = g.letter.index;
      $(".current", this.el).innerHTML = letterHTML(g.letter, "in");
      // First three letters of the day: the right bag glows, so the rule teaches itself.
      const guide = g.letter.index < 3 ? correctDir(g) : null;
      this.el.querySelectorAll<HTMLElement>(".bag").forEach((b) => b.classList.toggle("guide", b.dataset.dir === guide));
    }
    const left = Math.max(0, 1 - g.letterAge / g.letter.patience);
    const fuse = $(".fuse span", this.el);
    fuse.style.transform = `scaleX(${left})`;
    fuse.classList.toggle("low", left < 0.3);
  }

  react(events: GameEvent[]): void {
    for (const e of events) {
      if (e.type === "sorted") {
        if (e.got !== "down") {
          const d = this.g.bins[e.got as Bin];
          this.delivered[d]++;
          this.renderFill();
        }
        this.fly(e.letter!, e.got!, true);
        this.pop(`+${e.points}`, "good");
        this.thump(e.got!);
        sfx.stamp(multiplier(this.g.streak));
      } else if (e.type === "wrong") {
        this.fly(e.letter!, e.got!, false);
        this.pop("Complaint!", "bad");
        this.flash(e.expected!);
        sfx.wrong();
      } else if (e.type === "late") {
        this.pop("Too slow!", "bad");
        this.flash(e.expected!);
        sfx.wrong();
      } else if (e.type === "thanks") {
        this.say("A thank-you note! One complaint cleared.");
        sfx.bell();
      } else if (e.type === "hour") {
        sfx.bell();
        this.say(hourMessage(e.hour!));
      } else if (e.type === "routeChange") {
        this.renderBins();
        this.el.classList.remove("moved");
        void this.el.offsetWidth;
        this.el.classList.add("moved");
        window.setTimeout(() => this.el.classList.remove("moved"), 650);
        this.say(`${hourName(e.hour!)}: route change! The bags moved.`);
      }
    }
    this.render();
  }

  say(text: string): void {
    const b = $(".banner", this.el);
    b.textContent = text;
    b.classList.remove("show");
    void b.offsetWidth;
    b.classList.add("show");
  }

  private fly(l: Letter, dir: Dir, good: boolean): void {
    if (reduceMotion()) return;
    const ghost = document.createElement("div");
    ghost.className = `flyer fly-${dir} ${good ? "" : "fail"}`;
    ghost.setAttribute("aria-hidden", "true");
    ghost.innerHTML = letterHTML(l);
    $(".slot", this.el).appendChild(ghost);
    setTimeout(() => ghost.remove(), 420);
  }

  private pop(text: string, kind: string): void {
    const p = $(".pop", this.el);
    p.textContent = text;
    p.className = `pop ${kind}`;
    void p.offsetWidth;
    p.classList.add("show");
    clearTimeout(this.popTimer);
    this.popTimer = window.setTimeout(() => p.classList.remove("show"), 650);
  }

  private thump(dir: Dir): void {
    const bag = $(`[data-dir="${dir}"]`, this.el);
    bag.classList.remove("thump");
    void bag.offsetWidth;
    bag.classList.add("thump");
  }

  private flash(dir: Dir): void {
    const bag = $(`[data-dir="${dir}"]`, this.el);
    bag.classList.remove("hint");
    void bag.offsetWidth;
    bag.classList.add("hint");
    clearTimeout(Number(bag.dataset.hintTimer));
    bag.dataset.hintTimer = String(window.setTimeout(() => bag.classList.remove("hint"), 900));
  }
}

function hourMessage(hour: number): string {
  if (hour === UNLOCK.unstamped) return "10 AM: no stamp? Send it back (down).";
  if (hour === UNLOCK.forwarded) return "1 PM: forwarded mail. Follow the handwriting.";
  if (hour === UNLOCK.express) return "2 PM: express mail. Double points, less time.";
  if (hour === 7) return "4 PM: last hour before the truck!";
  return `${hourName(hour)}`;
}

// ---------- app ----------

const screens = ["title", "play", "results", "help"] as const;
type Screen = (typeof screens)[number];

function show(name: Screen): void {
  for (const s of screens) {
    const el = document.getElementById(`screen-${s}`)!;
    el.hidden = s !== name;
  }
  const focusTarget = document.querySelector<HTMLElement>(`#screen-${name} [data-autofocus]`);
  focusTarget?.focus();
}

let raf = 0;
let running = false;
let paused = false;
let desks: Desk[] = [];
let mode: Mode = "shift";
let keyMaps: Keys[] = [];
let countdownTimer = 0;

function bestKey(m: Mode, seed: number): string {
  return m === "daily" ? `ph-best-daily-${seed}` : "ph-best-shift";
}

function start(m: Mode, fixedSeed?: number): void {
  unlockAudio();
  mode = m;
  paused = false;
  $("#paused").hidden = true;
  const seed = fixedSeed ?? (m === "daily" ? dailySeed(new Date()) : (Math.random() * 2 ** 32) >>> 0);
  const field = $("#field");
  field.innerHTML = "";
  field.className = m === "versus" ? "field versus" : "field";
  desks = [];
  const players = m === "versus" ? 2 : 1;
  keyMaps = m === "versus" ? [P1_KEYS, P2_KEYS] : [SOLO_KEYS];
  const hintSets: Record<Dir, string>[] =
    m === "versus"
      ? [
          { left: "A", up: "W", right: "D", down: "S" },
          { left: "←", up: "↑", right: "→", down: "↓" },
        ]
      : [{ left: "←", up: "↑", right: "→", down: "↓" }];
  for (let i = 0; i < players; i++) {
    const g = newGame(seed);
    const desk: Desk = new Desk(field, g, m === "versus" ? `Player ${i + 1}` : null, hintSets[i]!, (dir) => {
      if (!running || paused || desk.g.over) return;
      desk.react(sort(desk.g, dir));
      checkEnd();
    });
    desks.push(desk);
  }
  $("#mode-label").textContent = m === "daily" ? "Daily route" : m === "versus" ? "Versus" : "Shift";
  show("play");
  if (fixedSeed === undefined) countdown();
}

function countdown(): void {
  running = false;
  let n = 3;
  const cd = $("#countdown");
  cd.hidden = false;
  const tickCd = () => {
    if (n === 0) {
      cd.hidden = true;
      sfx.bell();
      for (const d of desks) d.say("9 AM: sort to the bag with the same district.");
      running = true;
      paused = false;
      if (document.hidden) togglePause();
      last = performance.now();
      raf = requestAnimationFrame(loop);
      return;
    }
    cd.textContent = String(n);
    sfx.tick();
    n--;
    countdownTimer = window.setTimeout(tickCd, 650);
  };
  tickCd();
}

let last = 0;
function loop(now: number): void {
  if (!running) return;
  const dt = Math.min(100, now - last);
  last = now;
  if (!paused) {
    for (const d of desks) {
      if (!d.g.over) d.react(step(d.g, dt));
    }
    const t = Math.max(...desks.map((d) => d.g.t));
    $("#shift-bar span").style.transform = `scaleX(${Math.min(1, t / SHIFT_MS)})`;
    checkEnd();
  }
  if (running) raf = requestAnimationFrame(loop);
}

function checkEnd(): void {
  if (!running || desks.some((d) => !d.g.over)) return;
  running = false;
  cancelAnimationFrame(raf);
  sfx.horn();
  setTimeout(results, 500);
}

function results(): void {
  const box = $("#results-body");
  if (mode === "versus") {
    const [a, b] = desks.map((d) => d.g) as [Game, Game];
    const winner = a.score === b.score ? null : a.score > b.score ? 1 : 2;
    $("#results-title").textContent = winner ? `Player ${winner} wins the route` : "Dead heat";
    box.innerHTML = [a, b]
      .map(
        (g, i) => `<div class="card ${winner === i + 1 ? "win" : ""}"><h3>Player ${i + 1}</h3>
        <p class="big">${g.score}<small> pts</small></p>
        <dl><dt>Sorted</dt><dd>${g.sorted}</dd><dt>Best streak</dt><dd>${g.bestStreak}</dd><dt>Complaints</dt><dd>${g.complaints}</dd></dl></div>`,
      )
      .join("");
    $("#share").hidden = true;
  } else {
    const g = desks[0]!.g;
    const key = bestKey(mode, g.seed);
    const prev = Number(store.get(key) ?? 0);
    const isBest = g.score > prev;
    if (isBest && !document.documentElement.classList.contains("shot")) store.set(key, String(g.score));
    $("#results-title").textContent =
      g.overReason === "complaints" ? "Sent home early" : "The 5 PM truck is loaded";
    const up = nextRank(g.score);
    const most = Math.max(1, ...g.sheet.map((h) => h.sorted));
    const sheet = g.sheet
      .slice(0, g.overReason === "complaints" ? g.hour + 1 : HOURS)
      .map(
        (h, i) => `<li><span class="h">${hourName(i)}</span><span class="bar"><i style="width:${(h.sorted / most) * 100}%"></i></span><span class="n">${h.sorted}</span><span class="x">${h.complaints ? `${h.complaints} ✗` : ""}</span></li>`,
      )
      .join("");
    const sheetCard = `<div class="card sheet"><h3>Day sheet</h3><ol class="sheet-list" aria-label="Letters sorted each hour">${sheet}</ol></div>`;
    box.innerHTML = `<div class="card solo"><p class="rank">${rank(g.score)}</p>
      <p class="big">${g.score}<small> pts</small></p>
      ${isBest ? '<p class="best">New personal best</p>' : `<p class="prev">Best: ${prev}</p>`}
      <dl><dt>Sorted</dt><dd>${g.sorted}</dd><dt>Best streak</dt><dd>${g.bestStreak}</dd><dt>Complaints</dt><dd>${g.complaints} of ${MAX_COMPLAINTS}</dd><dt>Clocked out</dt><dd>${g.overReason === "complaints" ? clockLabel(g) : "5:00 PM"}</dd></dl>
      <p class="next">${up ? `${up.need} pts to ${up.name}` : "Top of the office."}</p></div>${sheetCard}`;
    const share = $("#share");
    share.hidden = false;
    share.dataset.text = `Post Haste ${mode === "daily" ? "daily route " + new Date().toLocaleDateString("en-US") : "shift"}: ${g.score} pts, ${g.sorted} letters, ${g.complaints} complaints. ${rank(g.score)}.`;
    share.textContent = "Copy score";
  }
  show("results");
  refreshBests();
}

function quit(): void {
  running = false;
  paused = false;
  clearTimeout(countdownTimer);
  cancelAnimationFrame(raf);
  $("#countdown").hidden = true;
  $("#paused").hidden = true;
  show("title");
}

function togglePause(): void {
  if (!running) return;
  paused = !paused;
  $("#paused").hidden = !paused;
  if (!paused) last = performance.now();
  else $("#resume").focus();
}

function refreshBests(): void {
  const s = store.get("ph-best-shift");
  const d = store.get(`ph-best-daily-${dailySeed(new Date())}`);
  $("#best-shift").textContent = s ? `Best ${s}` : "";
  $("#best-daily").textContent = d ? `Today ${d}` : "";
}

document.addEventListener("keydown", (e) => {
  const playing = !$("#screen-play").hidden;
  if (!playing) return;
  if (e.code === "Escape") {
    if (paused) quit();
    else togglePause();
    e.preventDefault();
    return;
  }
  if (e.code === "KeyP") {
    togglePause();
    return;
  }
  if (!running || paused || e.repeat) return;
  for (let i = 0; i < desks.length; i++) {
    const map = keyMaps[i]!;
    for (const dir of ["left", "up", "right", "down"] as Dir[]) {
      if (map[dir].includes(e.code)) {
        e.preventDefault();
        const desk = desks[i]!;
        if (!desk.g.over) {
          desk.react(sort(desk.g, dir));
          checkEnd();
        }
        return;
      }
    }
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && running && !paused) togglePause();
});

document.querySelectorAll<HTMLButtonElement>("[data-start]").forEach((b) =>
  b.addEventListener("click", () => start(b.dataset.start as Mode)),
);
$("#again").addEventListener("click", () => start(mode));
$("#to-title").addEventListener("click", () => show("title"));
$("#help-open").addEventListener("click", () => show("help"));
$("#help-close").addEventListener("click", () => show("title"));
$("#pause-btn").addEventListener("click", togglePause);
$("#resume").addEventListener("click", togglePause);
$("#quit").addEventListener("click", quit);
$("#share").addEventListener("click", async () => {
  const btn = $("#share");
  try {
    await navigator.clipboard.writeText(btn.dataset.text ?? "");
    btn.textContent = "Copied";
  } catch {
    btn.textContent = "Copy failed";
  }
});
const mute = $<HTMLButtonElement>("#mute");
const syncMute = () => {
  mute.textContent = isMuted() ? "Sound: off" : "Sound: on";
};
mute.addEventListener("click", () => {
  setMuted(!isMuted());
  store.set("ph-muted", isMuted() ? "1" : "0");
  syncMute();
});
setMuted(store.get("ph-muted") === "1");
syncMute();
refreshBests();

// Live title letter: a sample envelope that re-deals every few seconds.
(() => {
  const demo = document.getElementById("title-letter");
  if (!demo) return;
  let i = 0;
  const seed = 20261212;
  const draw = () => {
    if ($("#screen-title").hidden) return;
    const g = newGame(seed + i);
    // show later-day mail too, so the title hints at the twists
    const kinds = [0, 4, 1, 5];
    const l = { ...g.letter };
    const k = kinds[i % kinds.length]!;
    if (k === 4) l.forwardTo = l.district === "hill" ? "harbor" : "hill";
    if (k === 1) l.stamp = false;
    if (k === 5) l.express = true;
    demo.innerHTML = letterHTML(l, "in");
    demo.setAttribute("data-dir", correctDir(g, l));
    i++;
  };
  draw();
  setInterval(draw, 2600);
})();

// Screenshot hook for docs: ?shot=play&mode=versus&t=50000 freezes a desk at that time of day.
// ?shot=results plays a scripted shift to the end. Only reads the URL, never stores anything.
(() => {
  const q = new URLSearchParams(window.location.search);
  const shot = q.get("shot");
  if (!shot) return;
  document.documentElement.classList.add("shot");
  const m = (q.get("mode") as Mode) || "shift";
  start(m, 4242);
  const t = Number(q.get("t") ?? 30000);
  desks.forEach((d, i) => {
    // a plausible player: sorts each letter after a short look, missing now and then
    let n = 0;
    while (d.g.t < (shot === "results" ? SHIFT_MS + 1 : t) && !d.g.over) {
      d.react(step(d.g, 700 + ((n * 37 + i * 101) % 500)));
      if (d.g.over) break;
      const right = correctDir(d.g);
      const miss = (n + i * 3) % (shot === "results" ? 23 : 17) === 9;
      d.react(sort(d.g, miss ? (right === "down" ? "left" : "down") : right));
      n++;
    }
    d.react(step(d.g, 0));
  });
  $("#shift-bar span").style.transform = `scaleX(${Math.min(1, desks[0]!.g.t / SHIFT_MS)})`;
  if (shot === "results") {
    for (const d of desks) d.g.over = true;
    results();
  }
})();

export { ARROW };
