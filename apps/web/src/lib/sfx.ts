// Tiny synthesized sound effects: no audio files to download.

let ctx: AudioContext | null = null;
let muted = localStorage.getItem("lc:muted") === "1";

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem("lc:muted", m ? "1" : "0");
}

/** Browsers only allow audio after a tap/click. */
export function unlockAudio() {
  ac();
}

function tone(freq: number, end: number, dur: number, type: OscillatorType, vol: number, at = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(end, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, freq: number, vol: number) {
  const a = ac();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = 0.8;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

export const sfx = {
  flick: () => noise(0.09, 2600, 0.5),
  deal: () => noise(0.05, 3200, 0.25),
  slap: () => {
    noise(0.12, 1400, 0.7);
    tone(160, 70, 0.12, "sine", 0.25);
  },
  pop: () => tone(520, 880, 0.12, "sine", 0.18),
  turn: () => {
    tone(660, 660, 0.18, "triangle", 0.12);
    tone(990, 990, 0.25, "triangle", 0.09, 0.09);
  },
  nope: () => tone(180, 120, 0.16, "square", 0.05),
  whoosh: () => noise(0.35, 700, 0.35),
  alarm: () => {
    tone(880, 880, 0.1, "square", 0.06);
    tone(660, 660, 0.12, "square", 0.06, 0.12);
  },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.32, "triangle", 0.14, i * 0.11)),
};

export type SfxName = keyof typeof sfx;
