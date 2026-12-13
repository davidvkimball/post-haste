import { icon, type IconName } from "../icons.ts";
import {
  BINS,
  DISTRICT_NAME,
  HOUR_MS,
  MAX_COMPLAINTS,
  SHIFT_MS,
  UNLOCK,
  FREEZE_MS,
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
import { sfx, music, unlockAudio, setMuted, isMuted } from "../audio.ts";
import { slideBag, loadTruck } from "./choreo.ts";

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

const ARROW: Record<Dir, string> = { left: icon("left"), up: icon("up"), right: icon("right"), down: icon("down") };
const ARROW_NAME: Record<Dir, string> = { left: "left arrow", up: "up arrow", right: "right arrow", down: "down arrow" };

// Static markup carries data-icon placeholders; fill them from the one icon pack.
document.querySelectorAll<HTMLElement>("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon as IconName)));

function letterHTML(l: Letter, cls = ""): string {
  const dname = DISTRICT_NAME[l.district];
  const stamp = l.stamp
    ? `<span class="stamp" aria-hidden="true"><span class="stamp-art"></span><span class="stamp-val">2c</span></span>`
    : `<span class="stamp none">No<br />stamp</span>`;
  const fwd = l.forwardTo
    ? `<span class="fwd d-${l.forwardTo}"><small>Moved to</small><i class="shape">${SHAPE[l.forwardTo]}</i>${DISTRICT_NAME[l.forwardTo]}</span>`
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
    <span class="postmark" aria-hidden="true"><span>9 AM</span></span>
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
  private stampTimer = 0;
  private bigTimer = 0;
  private shakeTimer = 0;
  private lastMult = 1;
  private lowWarned = -1;
  private delivered: Record<District, number> = { harbor: 0, market: 0, hill: 0 };
  private keyHint: Record<Dir, string>;
  /** In versus both desks see shared events (hours, bag moves); only the first plays their sounds. */
  primary = true;

  constructor(root: HTMLElement, g: Game, label: string | null, hints: Record<Dir, string>, onSort: (dir: Dir) => void) {
    this.g = g;
    this.onSort = onSort;
    this.keyHint = hints;
    const kbd = (d: Dir) => (hints[d].length === 1 ? hints[d] : ARROW[d]);
    this.el = document.createElement("section");
    this.el.className = "desk";
    if (label) this.el.setAttribute("aria-label", label);
    this.el.innerHTML = `
      ${label ? `<h2 class="desk-name">${label}</h2>` : ""}
      <div class="meter">
        <span class="clock"></span>
        <span class="score"><b>0</b></span>
        <span class="mult">x1</span>
        <span class="streak"></span>
        <span class="complaints" role="img" aria-label="Complaints: 0 of 5"></span>
      </div>
      <div class="sorter">
        ${BINS.map((b) => `<button class="bag bag-${b}" data-dir="${b}" type="button"><span class="bag-fill" aria-hidden="true"></span><span class="bag-shape"></span><span class="bag-name"></span><kbd>${kbd(b)}</kbd><span class="bag-count" aria-hidden="true"></span></button>`).join("")}
        <div class="slot" aria-live="polite">
          <div class="current-wrap">
            <div class="current"></div>
            <div class="fuse"><span></span></div>
          </div>
          <div class="pop" aria-hidden="true"></div>
          <div class="route-stamp" aria-hidden="true"></div>
          <div class="big-pop" aria-hidden="true"></div>
        </div>
        <button class="bag bag-down tray" data-dir="down" type="button">${icon("undo")}<span class="bag-name">Return to sender</span><kbd>${kbd("down")}</kbd></button>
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
      btn.setAttribute("aria-label", `${DISTRICT_NAME[d]} sack, key ${this.keyHint[b]}`);
    }
    this.renderFill();
  }

  private renderFill(): void {
    for (const b of BINS) {
      const d = this.g.bins[b];
      const btn = $(`.bag-${b}`, this.el);
      const n = this.delivered[d];
      btn.style.setProperty("--fill", String(Math.min(1, n / 40)));
      $(".bag-count", btn).textContent = n ? String(n) : "";
    }
    $(".tray", this.el).setAttribute("aria-label", `Return to sender, key ${this.keyHint.down}`);
  }

  render(): void {
    const g = this.g;
    $(".clock", this.el).textContent = clockLabel(g);
    $(".score b", this.el).textContent = String(g.score);
    $(".streak", this.el).textContent = g.streak >= 3 ? `${g.streak} in a row` : "";
    $(".slot", this.el).classList.toggle("frozen", g.freeze > 0);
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
    if (left < 0.3 && left > 0 && this.lowWarned !== g.letter.index && running && !g.over) {
      this.lowWarned = g.letter.index;
      sfx.tick();
    }
  }

  react(events: GameEvent[]): void {
    let hourSaid = false;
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
        const m = multiplier(this.g.streak);
        sfx.stamp(m);
        if (m > this.lastMult) {
          this.big(`x${m}!`);
          sfx.levelUp(m);
        }
        this.lastMult = m;
      } else if (e.type === "wrong") {
        this.fly(e.letter!, e.got!, false);
        this.pop("Complaint!", "bad");
        this.flash(e.expected!);
        this.shake();
        sfx.wrong();
        this.lastMult = 1;
      } else if (e.type === "late") {
        this.pop("Too slow!", "bad");
        this.flash(e.expected!);
        this.shake();
        sfx.wrong();
        this.lastMult = 1;
      } else if (e.type === "thanks") {
        this.say("Thank-you note: one complaint cleared");
        sfx.bell();
      } else if (e.type === "hour") {
        if (this.primary) sfx.bell();
        const msg = hourMessage(e.hour!);
        if (msg) {
          this.say(msg);
          hourSaid = true;
        }
        const rule = ruleStamp(e.hour!);
        if (rule) this.stampRule(rule);
      } else if (e.type === "routeChange") {
        this.moveBags(e.rush === true);
        if (this.primary) sfx.whistle(e.rush === true);
        if (!hourSaid) this.say(e.rush ? "Sacks moved" : `${hourName(e.hour!)}: route change`);
      }
    }
    this.el.classList.toggle("out", this.g.over && this.g.overReason === "complaints");
    this.render();
  }

  // The bags slide from their old places to their new ones (FLIP), and a
  // rubber stamp lands on the letter.
  private moveBags(rush: boolean): void {
    const before = new Map<District, DOMRect>();
    for (const b of BINS) {
      const btn = $(`.bag-${b}`, this.el);
      const d = DISTRICTS_BY_CLASS.find((x) => btn.classList.contains(`d-${x}`));
      if (d && btn.getBoundingClientRect) before.set(d, btn.getBoundingClientRect());
    }
    this.renderBins();
    if (!reduceMotion() && !document.documentElement.classList.contains("shot")) {
      for (const b of BINS) {
        const btn = $(`.bag-${b}`, this.el);
        const old = before.get(this.g.bins[b]);
        if (!old || typeof btn.animate !== "function") continue;
        const now = btn.getBoundingClientRect();
        // Rects are in screen pixels; on big screens the play screen is zoomed, so
        // convert back to the bag's own CSS pixels.
        const z = screenZoom(btn);
        const dx = (old.left + old.width / 2 - (now.left + now.width / 2)) / z;
        const dy = (old.top + old.height / 2 - (now.top + now.height / 2)) / z;
        slideBag(btn, dx, dy, rush);
      }
    }
    const stamp = $(".route-stamp", this.el);
    if (performance.now() < this.ruleUntil) return; // a new rule's stamp is showing; keep it
    stamp.textContent = rush ? "Sacks moved" : "Route change";
    stamp.classList.remove("show");
    void stamp.offsetWidth;
    stamp.classList.add("show");
    clearTimeout(this.stampTimer);
    this.stampTimer = window.setTimeout(() => stamp.classList.remove("show"), rush ? 500 : 900);
  }

  private ruleUntil = 0;

  // A new rule lands on the desk as a rubber stamp and play holds for a moment,
  // so the player reads it instead of meeting it as a wrong sort.
  stampRule(text: string): void {
    const stamp = $(".route-stamp", this.el);
    stamp.textContent = text;
    stamp.classList.remove("show");
    void stamp.offsetWidth;
    stamp.classList.add("show");
    this.g.freeze = Math.max(this.g.freeze, FREEZE_MS * 2);
    this.ruleUntil = performance.now() + 1300;
    clearTimeout(this.stampTimer);
    this.stampTimer = window.setTimeout(() => stamp.classList.remove("show"), 1300);
  }

  // A press during the pause after a move: wiggle the stamp so the player knows to wait.
  nudge(): void {
    const stamp = $(".route-stamp", this.el);
    stamp.classList.remove("nudge");
    void stamp.offsetWidth;
    stamp.classList.add("nudge");
  }

  private big(text: string): void {
    const b = $(".big-pop", this.el);
    b.textContent = text;
    b.classList.remove("show");
    void b.offsetWidth;
    b.classList.add("show");
    clearTimeout(this.bigTimer);
    this.bigTimer = window.setTimeout(() => b.classList.remove("show"), 750);
  }

  private shake(): void {
    const s = $(".sorter", this.el);
    s.classList.remove("shake");
    void s.offsetWidth;
    s.classList.add("shake");
    clearTimeout(this.shakeTimer);
    this.shakeTimer = window.setTimeout(() => s.classList.remove("shake"), 350);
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
    if (good) ghost.querySelector(".env")?.insertAdjacentHTML("beforeend", '<span class="sorted-stamp">Sorted</span>');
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

function ruleStamp(hour: number): string {
  if (hour === UNLOCK.unstamped) return "No stamp? Return";
  if (hour === UNLOCK.forwarded) return "Forwarded";
  if (hour === UNLOCK.express) return "Express x2";
  if (hour === 5) return "Rush hour";
  return "";
}

function hourMessage(hour: number): string {
  if (hour === UNLOCK.unstamped) return "10 AM: no stamp, return it";
  if (hour === UNLOCK.forwarded) return "Noon: follow the yellow sticker";
  if (hour === UNLOCK.express) return "1 PM: express pays double";
  if (hour === 5) return "2 PM: sacks move every 6 s";
  if (hour === 6) return "3 PM: every 4 s";
  if (hour === 7) return "4 PM: every 3 s";
  return "";
}

const DISTRICTS_BY_CLASS: District[] = ["harbor", "market", "hill"];

// ---------- app ----------

const screens = ["title", "play", "results", "help"] as const;
type Screen = (typeof screens)[number];

function show(name: Screen): void {
  for (const s of screens) {
    const el = document.getElementById(`screen-${s}`)!;
    el.hidden = s !== name;
  }
  const focusTarget = document.querySelector<HTMLElement>(`#screen-${name} [data-autofocus]`);
  // focus the main action without scrolling it into view: each screen opens at its top
  focusTarget?.focus({ preventScroll: true });
  window.scrollTo?.(0, 0);
}

let raf = 0;
let running = false;
let paused = false;
let desks: Desk[] = [];
let mode: Mode = "shift";
let keyMaps: Keys[] = [];
let matchWins = [0, 0];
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
          ARROW_NAME,
        ]
      : [ARROW_NAME];
  for (let i = 0; i < players; i++) {
    const g = newGame(seed);
    const desk: Desk = new Desk(field, g, m === "versus" ? `Player ${i + 1}` : null, hintSets[i]!, (dir) => {
      if (!running || paused || desk.g.over) return;
      if (desk.g.freeze > 0) return desk.nudge();
      desk.react(sort(desk.g, dir));
      checkEnd();
    });
    desk.primary = i === 0;
    desks.push(desk);
  }
  $("#mode-label").textContent = m === "daily" ? "Daily route" : m === "versus" ? "Versus" : "Shift";
  $("#lead").hidden = m !== "versus";
  if (m === "versus") updateLead();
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
      for (const d of desks) d.say("Match the district");
      running = true;
      paused = false;
      music.start();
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
    if (mode === "versus") updateLead();
    const t = Math.max(...desks.map((d) => d.g.t));
    music.setHour(Math.max(...desks.map((d) => d.g.hour)));
    $("#shift-bar span").style.transform = `scaleX(${Math.min(1, t / SHIFT_MS)})`;
    $("#shift-bar").style.setProperty("--p", String(Math.min(1, t / SHIFT_MS)));
    checkEnd();
  }
  if (running) raf = requestAnimationFrame(loop);
}

function checkEnd(): void {
  if (!running || desks.some((d) => !d.g.over)) return;
  running = false;
  cancelAnimationFrame(raf);
  music.stop();
  sfx.horn();
  setTimeout(results, 500);
}

// A one-line brag with a sparkline of letters per hour, 9 AM to 4 PM.
export function shareLine(g: Game, label: string): string {
  const bars = "▁▂▃▄▅▆▇█";
  const most = Math.max(1, ...g.sheet.map((h) => h.sorted));
  const spark = g.sheet.map((h, i) => (g.overReason === "complaints" && i > g.hour ? "·" : bars[Math.round((h.sorted / most) * 7)])).join("");
  return `Post Haste ${label}: ${g.score} pts, ${g.sorted} letters ${spark} ${rank(g.score)}${g.overReason === "complaints" ? ", sent home early" : ""}.`;
}

function updateLead(): void {
  const [a, b] = desks.map((d) => d.g) as [Game, Game];
  const diff = a.score - b.score;
  $("#lead-text").textContent = diff === 0 ? "Level" : `P${diff > 0 ? 1 : 2} +${Math.abs(diff)}`;
  $("#lead-text").className = diff > 0 ? "p1" : diff < 0 ? "p2" : "";
  const share = 50 + Math.max(-50, Math.min(50, (diff / 800) * 50));
  $(".tug i").style.width = `${share}%`;
}

function results(): void {
  const box = $("#results-body");
  const match = $("#match");
  match.hidden = mode !== "versus";
  $("#screen-results").classList.toggle("vs", mode === "versus");
  $("#again .mode-name").textContent = mode === "versus" ? "Rematch" : "Another shift";
  if (mode === "versus") {
    const [a, b] = desks.map((d) => d.g) as [Game, Game];
    const winner = a.score === b.score ? null : a.score > b.score ? 1 : 2;
    if (winner) matchWins[winner - 1]!++;
    const [w1, w2] = matchWins as [number, number];
    if (w1 >= 2 || w2 >= 2) {
      match.textContent = `Player ${w1 > w2 ? 1 : 2} takes the match, ${Math.max(w1, w2)} to ${Math.min(w1, w2)}! Rematch starts a new one.`;
      matchWins = [0, 0];
    } else {
      match.textContent =
        w1 === w2 ? `Best of three: level at ${w1} each.` : `Best of three: Player ${w1 > w2 ? 1 : 2} leads ${Math.max(w1, w2)} to ${Math.min(w1, w2)}.`;
    }
    $("#results-title").textContent = winner ? `Player ${winner} wins the route` : "Dead heat";
    const margin = Math.abs(a.score - b.score);
    if (winner) match.textContent = `By ${margin} ${margin === 1 ? "pt" : "pts"}. ${match.textContent}`;
    box.innerHTML = [a, b]
      .map(
        (g, i) => `<div class="card ${winner === i + 1 ? "win" : ""}"><h3>Player ${i + 1}</h3>
        <p class="big">${g.score}</p>
        ${winner === i + 1 ? '<span class="win-stamp">Winner</span>' : ""}
        ${g.overReason === "complaints" ? `<p class="prev">Sent home at ${clockLabel(g)}</p>` : ""}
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
    $("#results-van").hidden = g.overReason === "complaints";
    const up = nextRank(g.score);
    const most = Math.max(1, ...g.sheet.map((h) => h.sorted));
    const sheet = g.sheet
      .slice(0, g.overReason === "complaints" ? g.hour + 1 : HOURS)
      .map(
        (h, i) => `<li><span class="h">${hourName(i)}</span><span class="bar"><i style="width:${(h.sorted / most) * 100}%"></i></span><span class="n">${h.sorted}</span><span class="x">${h.complaints ? `${icon("x")}${h.complaints}` : ""}</span></li>`,
      )
      .join("");
    const sheetCard = `<div class="card sheet"><h3>Day sheet</h3><ol class="sheet-list" aria-label="Letters sorted each hour">${sheet}</ol></div>`;
    box.innerHTML = `<div class="card solo"><p class="rank">${rank(g.score)}</p>
      <p class="big">${g.score}</p>
      ${isBest ? '<p class="best">New personal best</p>' : `<p class="prev">Best: ${prev}</p>`}
      <dl><dt>Sorted</dt><dd>${g.sorted}</dd><dt>Best streak</dt><dd>${g.bestStreak}</dd><dt>Complaints</dt><dd>${g.complaints} of ${MAX_COMPLAINTS}</dd>${g.cleared ? `<dt>Cleared by thank-you notes</dt><dd>${g.cleared}</dd>` : ""}<dt>Clocked out</dt><dd>${g.overReason === "complaints" ? clockLabel(g) : "5:00 PM"}</dd></dl>
      <p class="next">${up ? `${up.need} pts to ${up.name}` : "Top of the office."}</p></div>${sheetCard}`;
    const share = $("#share");
    share.hidden = false;
    share.dataset.text = shareLine(g, mode === "daily" ? `daily route ${new Date().toLocaleDateString("en-US")}` : "shift");
    $(".share-label", share).textContent = "Copy score";
  }
  show("results");
  if (!reduceMotion() && !document.documentElement.classList.contains("shot")) loadTruck($("#screen-results"));
  refreshBests();
}

function quit(): void {
  running = false;
  paused = false;
  music.stop();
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
  if (!paused) unlockAudio(); // mobile browsers suspend audio in a background tab
  music.pause(paused);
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
  if (e.repeat) return; // a held Esc must not pause and then clock out
  if (e.code === "KeyM") {
    toggleMute();
    return;
  }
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
  if (!running || paused) return;
  for (let i = 0; i < desks.length; i++) {
    const map = keyMaps[i]!;
    for (const dir of ["left", "up", "right", "down"] as Dir[]) {
      if (map[dir].includes(e.code)) {
        e.preventDefault();
        const desk = desks[i]!;
        if (desk.g.freeze > 0) desk.nudge();
        else if (!desk.g.over) {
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
  b.addEventListener("click", () => {
    matchWins = [0, 0];
    start(b.dataset.start as Mode);
  }),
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
    $(".share-label", btn).textContent = "Copied";
  } catch {
    $(".share-label", btn).textContent = "Copy failed";
  }
});
const muteButtons = [$<HTMLButtonElement>("#mute"), $<HTMLButtonElement>("#mute-pause")];
const syncMute = () => {
  for (const b of muteButtons) {
    b.innerHTML = icon(isMuted() ? "soundOff" : "soundOn");
    b.setAttribute("aria-pressed", String(!isMuted()));
  }
};
function toggleMute(): void {
  setMuted(!isMuted());
  store.set("ph-muted", isMuted() ? "1" : "0");
  syncMute();
}
for (const b of muteButtons) b.addEventListener("click", toggleMute);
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
  if (q.get("fx")) document.documentElement.classList.add("shot-fx");
  const m = (q.get("mode") as Mode) || "shift";
  start(m, 4242);
  const t = Number(q.get("t") ?? 30000);
  desks.forEach((d, i) => {
    // a plausible player: sorts each letter after a short look, missing now and then
    let n = 0;
    while (d.g.t < (shot === "results" ? SHIFT_MS + 1 : t) && !d.g.over) {
      d.react(step(d.g, 700 + ((n * 37 + i * 101) % 500)));
      if (d.g.freeze > 0) d.react(step(d.g, d.g.freeze));
      if (d.g.over) break;
      const right = correctDir(d.g);
      const miss = (n + i * 3) % (shot === "results" ? 23 : 17) === 9;
      d.react(sort(d.g, miss ? (right === "down" ? "left" : "down") : right));
      n++;
    }
    d.react(step(d.g, 0));
  });
  $("#shift-bar span").style.transform = `scaleX(${Math.min(1, desks[0]!.g.t / SHIFT_MS)})`;
  $("#shift-bar").style.setProperty("--p", String(Math.min(1, desks[0]!.g.t / SHIFT_MS)));
  if (m === "versus") updateLead();
  if (shot === "results") {
    for (const d of desks) d.g.over = true;
    results();
  }
})();

export { ARROW };

// The CSS zoom set on the enclosing screen (big-window scaling), or 1.
function screenZoom(el: Element): number {
  const screen = el.closest(".screen");
  if (!screen || typeof getComputedStyle !== "function") return 1;
  const z = parseFloat(getComputedStyle(screen).getPropertyValue("zoom"));
  return Number.isFinite(z) && z > 0 ? z : 1;
}
