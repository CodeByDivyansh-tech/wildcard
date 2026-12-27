import { useSyncExternalStore } from "react";

/**
 * Game sounds, made on the fly with Web Audio: no audio files to download.
 * One global mute, remembered on this device. Nothing plays until the
 * player has touched the page (browsers require that anyway).
 */
let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem("toli.muted") === "1";
  } catch {
    return false;
  }
})();
const subs = new Set<() => void>();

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

export function setMuted(v: boolean) {
  muted = v;
  try {
    localStorage.setItem("toli.muted", v ? "1" : "0");
  } catch {
    /* ignore */
  }
  if (v) engine.stop();
  for (const cb of subs) cb();
}

export function useMuted(): [boolean, (v: boolean) => void] {
  const m = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => void subs.delete(cb);
    },
    () => muted,
  );
  return [m, setMuted];
}

function tone(freq: number, dur: number, type: OscillatorType = "sine", gain = 0.12, at = 0, slideTo?: number) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur: number, gain = 0.08, at = 0, hp = 1200) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + at;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = hp;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t0);
}

export const sfx = {
  tap: () => tone(660, 0.05, "triangle", 0.05),
  dice: () => {
    for (let i = 0; i < 6; i++) noise(0.05, 0.07, i * 0.07, 1800);
    tone(220, 0.08, "square", 0.04, 0.45);
  },
  step: () => tone(880, 0.045, "triangle", 0.05),
  capture: () => {
    tone(520, 0.25, "sawtooth", 0.07, 0, 130);
    noise(0.12, 0.06, 0.02, 600);
  },
  home: () => [660, 880, 1320].forEach((f, i) => tone(f, 0.16, "triangle", 0.08, i * 0.09)),
  turn: () => [523, 784].forEach((f, i) => tone(f, 0.12, "sine", 0.08, i * 0.1)),
  bad: () => tone(200, 0.12, "square", 0.04),
  boost: () => {
    tone(180, 0.35, "sawtooth", 0.05, 0, 620);
    noise(0.3, 0.05, 0, 900);
  },
  beep: () => tone(440, 0.18, "square", 0.06),
  go: () => tone(880, 0.42, "square", 0.07),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.18, "triangle", 0.09, i * 0.11)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.22, "triangle", 0.06, i * 0.16)),
  lap: () => [784, 988].forEach((f, i) => tone(f, 0.14, "square", 0.05, i * 0.08)),
  pop: () => tone(1200, 0.06, "sine", 0.05, 0, 600),
  /** Three cards landing: a new hand. */
  deal: () => [0, 1, 2].forEach((i) => noise(0.05, 0.08, i * 0.09, 1600)),
  /** Pool: ball on ball, cushion, pocket, cue strike. */
  click: (v = 1) => tone(2100, 0.02, "triangle", 0.035 * Math.min(1, Math.max(0.25, v))),
  cushion: () => tone(150, 0.06, "sine", 0.05),
  drop: () => tone(180, 0.16, "sine", 0.08, 0, 70),
  strike: (v = 1) => tone(900, 0.03, "triangle", 0.05 * Math.min(1, Math.max(0.3, v))),
};

/** A continuous engine note for racing; pitch follows speed. */
export const engine = (() => {
  let osc: OscillatorNode | null = null;
  let osc2: OscillatorNode | null = null;
  let gain: GainNode | null = null;
  return {
    start() {
      const a = ac();
      if (!a || osc) return;
      osc = a.createOscillator();
      osc2 = a.createOscillator();
      gain = a.createGain();
      const lp = a.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 900;
      osc.type = "sawtooth";
      osc2.type = "square";
      gain.gain.value = 0.0001;
      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(gain).connect(a.destination);
      osc.start();
      osc2.start();
    },
    set(speed01: number, throttle: boolean) {
      if (!osc || !osc2 || !gain || !ctx) return;
      const f = 55 + speed01 * 150;
      osc.frequency.setTargetAtTime(f, ctx.currentTime, 0.06);
      osc2.frequency.setTargetAtTime(f * 0.5, ctx.currentTime, 0.06);
      gain.gain.setTargetAtTime(throttle ? 0.045 : 0.025, ctx.currentTime, 0.1);
    },
    stop() {
      try {
        osc?.stop();
        osc2?.stop();
      } catch {
        /* already stopped */
      }
      osc = osc2 = null;
      gain = null;
    },
  };
})();
