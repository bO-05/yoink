// Tiny synthesized sound kit (no audio files): rips, pops, slide-whistle yoinks, sleigh bells.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = (() => {
  try {
    return localStorage.getItem("yoink:muted") === "1";
  } catch {
    return false;
  }
})();
const listeners = new Set<() => void>();

export function isMuted() {
  return muted;
}
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem("yoink:muted", m ? "1" : "0");
  } catch {
    /* ignore */
  }
  if (master) master.gain.value = m ? 0 : 0.55;
  listeners.forEach((l) => l());
}
export function onMuteChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function ac(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Call from any user gesture so iOS unlocks audio. */
export function unlockAudio() {
  ac();
}

function noiseBuffer(c: AudioContext, seconds: number) {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.3, slideTo?: number) {
  const c = ac();
  if (!c || !master || muted) return;
  const t = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(start: number, dur: number, freq: number, q = 1, gain = 0.4, type: BiquadFilterType = "bandpass") {
  const c = ac();
  if (!c || !master || muted) return;
  const t = c.currentTime + start;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, dur + 0.05);
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.05);
}

export const sfx = {
  tap() {
    tone(660, 0, 0.06, "triangle", 0.12);
  },
  pop() {
    tone(420, 0, 0.12, "sine", 0.35, 900);
  },
  join() {
    tone(784, 0, 0.12, "triangle", 0.18);
    tone(1175, 0.08, 0.18, "triangle", 0.16);
  },
  rip() {
    for (let i = 0; i < 5; i++) noise(i * 0.045, 0.08, 1800 + Math.random() * 2400, 0.8, 0.35);
  },
  reveal() {
    // sparkly arpeggio
    [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.05 + i * 0.06, 0.35, "sine", 0.14));
    bells(0.2);
  },
  yoink() {
    // slide whistle up + boing
    tone(380, 0, 0.32, "sine", 0.25, 1500);
    tone(200, 0.32, 0.25, "square", 0.06, 120);
    noise(0, 0.25, 900, 0.5, 0.12, "highpass");
  },
  frozen() {
    [2637, 3136, 2349, 2794].forEach((f, i) => tone(f, i * 0.07, 0.5, "sine", 0.08));
    noise(0, 0.6, 6000, 2, 0.08, "highpass");
  },
  yourTurn() {
    tone(523, 0, 0.14, "triangle", 0.2);
    tone(784, 0.12, 0.22, "triangle", 0.2);
  },
  tick() {
    tone(1400, 0, 0.03, "square", 0.04);
  },
  shake() {
    for (let i = 0; i < 4; i++) noise(i * 0.07, 0.05, 2500, 3, 0.18);
  },
  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => tone(f, i * 0.11, 0.24, "triangle", 0.16));
    bells(0.5);
  },
  error() {
    tone(220, 0, 0.12, "square", 0.06, 180);
  },
};

function bells(start: number) {
  for (let i = 0; i < 6; i++) {
    noise(start + i * 0.05 + Math.random() * 0.02, 0.12, 7000 + Math.random() * 2000, 6, 0.09);
  }
}

export function vibrate(pattern: number | number[]) {
  try {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.(pattern);
  } catch {
    /* ignore */
  }
}
