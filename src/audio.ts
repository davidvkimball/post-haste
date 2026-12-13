// All sound is synthesized with Web Audio: no files to load.

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(v: boolean): void {
  muted = v;
  if (musicGain && ctx) musicGain.gain.setTargetAtTime(v ? 0 : 0.5, ctx.currentTime, 0.05);
}
export function isMuted(): boolean {
  return muted;
}

export function unlockAudio(): void {
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, when = 0, slideTo?: number): void {
  if (muted || !ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function thud(vol: number): void {
  if (muted || !ctx) return;
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * 0.06);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 900;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

// Pentatonic steps so a streak climbs pleasantly.
const STEPS = [392, 440, 523.25, 587.33];

export const sfx = {
  stamp(mult: number): void {
    thud(0.5);
    tone(120, 0.08, "sine", 0.35, 0, 60);
    tone(STEPS[Math.min(STEPS.length, mult) - 1]!, 0.09, "triangle", 0.12, 0.01);
  },
  wrong(): void {
    tone(150, 0.22, "square", 0.08, 0, 110);
    tone(155, 0.22, "square", 0.06, 0.01, 112);
  },
  bell(): void {
    tone(1318.5, 0.7, "sine", 0.12);
    tone(1975.5, 0.5, "sine", 0.05, 0.01);
  },
  tick(): void {
    tone(660, 0.07, "triangle", 0.1);
  },
  whistle(rush: boolean): void {
    // a sorting-office whistle: two quick chirps (one for a rush move)
    tone(1800, 0.09, "sine", 0.1, 0, 2300);
    if (!rush) tone(1800, 0.16, "sine", 0.1, 0.13, 2500);
  },
  levelUp(mult: number): void {
    const base = [523.25, 659.25, 783.99][Math.min(2, mult - 2)] ?? 523.25;
    tone(base, 0.12, "triangle", 0.12);
    tone(base * 1.25, 0.12, "triangle", 0.12, 0.08);
    tone(base * 1.5, 0.22, "triangle", 0.12, 0.16);
  },
  horn(): void {
    tone(220, 0.45, "sawtooth", 0.06);
    tone(277.2, 0.45, "sawtooth", 0.05);
    tone(220, 0.6, "sawtooth", 0.06, 0.5);
    tone(277.2, 0.6, "sawtooth", 0.05, 0.5);
  },
};

// ---------- music ----------
// A small synthesized loop: walking bass, woodblock on the off-beats, a hi-hat tick.
// Tempo rises each hour. Scheduled ahead with a look-ahead timer so it stays in time.

const BASS = [55, 0, 65.41, 0, 73.42, 0, 65.41, 61.74, 55, 0, 82.41, 0, 73.42, 0, 65.41, 0]; // A minor walk
let musicTimer = 0;
let nextNote = 0;
let stepIdx = 0;
let bpm = 104;
let musicGain: GainNode | null = null;

function blip(freq: number, when: number, dur: number, type: OscillatorType, vol: number): void {
  if (!ctx || !musicGain) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, when);
  g.gain.setValueAtTime(vol, when);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  o.connect(g).connect(musicGain);
  o.start(when);
  o.stop(when + dur + 0.02);
}

function noiseTick(when: number, vol: number): void {
  if (!ctx || !musicGain) return;
  const len = Math.floor(ctx.sampleRate * 0.03);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
  const src = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = 6000;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  src.connect(f).connect(g).connect(musicGain);
  src.start(when);
}

function schedule(): void {
  if (!ctx) return;
  const stepDur = 60 / bpm / 2; // eighth notes
  // after a throttled background tab, skip ahead rather than play a burst of late notes
  if (nextNote < ctx.currentTime - 0.05) nextNote = ctx.currentTime + 0.02;
  while (nextNote < ctx.currentTime + 0.12) {
    const i = stepIdx % 16;
    const f = BASS[i]!;
    if (f) blip(f, nextNote, stepDur * 1.6, "triangle", 0.22);
    if (i % 4 === 2) blip(1180, nextNote, 0.05, "square", 0.035); // woodblock
    if (i % 2 === 1) noiseTick(nextNote, 0.05);
    if (i === 0 && stepIdx % 32 === 0) blip(440, nextNote, 0.25, "sine", 0.04);
    nextNote += stepDur;
    stepIdx++;
  }
}

export const music = {
  start(): void {
    if (!ctx || musicTimer) return;
    musicGain = ctx.createGain();
    musicGain.gain.value = muted ? 0 : 0.5;
    musicGain.connect(ctx.destination);
    nextNote = ctx.currentTime + 0.05;
    stepIdx = 0;
    bpm = 104;
    musicTimer = window.setInterval(schedule, 40);
    schedule();
  },
  setHour(hour: number): void {
    bpm = 104 + hour * 8; // 104 at 9 AM, 160 at 4 PM
  },
  stop(): void {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = 0;
    if (musicGain && ctx) {
      musicGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      const g = musicGain;
      setTimeout(() => g.disconnect(), 300);
    }
    musicGain = null;
  },
  pause(p: boolean): void {
    if (!musicGain || !ctx) return;
    musicGain.gain.setTargetAtTime(p || muted ? 0 : 0.5, ctx.currentTime, 0.05);
    // stop scheduling notes while paused; pick up from now on resume
    if (p && musicTimer) {
      clearInterval(musicTimer);
      musicTimer = 0;
    } else if (!p && !musicTimer) {
      nextNote = ctx.currentTime + 0.05;
      musicTimer = window.setInterval(schedule, 40);
    }
  },
};
