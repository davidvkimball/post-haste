// All sound is synthesized with Web Audio: no files to load.

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(v: boolean): void {
  muted = v;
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
  horn(): void {
    tone(220, 0.45, "sawtooth", 0.06);
    tone(277.2, 0.45, "sawtooth", 0.05);
    tone(220, 0.6, "sawtooth", 0.06, 0.5);
    tone(277.2, 0.6, "sawtooth", 0.05, 0.5);
  },
};
