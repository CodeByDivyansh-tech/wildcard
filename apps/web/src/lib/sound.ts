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
  /** Cars touching, or a car into the barrier. `v` is how hard, 0 to 1. */
  thud: (v = 1) => {
    const k = Math.min(1, Math.max(0.2, v));
    tone(120, 0.16 + k * 0.1, "sine", 0.22 * k, 0, 45);
    noise(0.07 + k * 0.1, 0.16 * k, 0, 500);
    if (k > 0.55) noise(0.22, 0.05 * k, 0.03, 2600);
  },
  /** Air going past: a jump, a slide, something that nearly hit you. */
  whoosh: (v = 1) => noise(0.16 + v * 0.05, 0.035 * v, 0, 700 + v * 500),
  /** Coins in a row climb a cheerful scale. */
  coin: (n = 0) => tone(988 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26][Math.min(11, n)] / 12), 0.07, "triangle", 0.045),
  /** Three cards landing: a new hand. */
  deal: () => [0, 1, 2].forEach((i) => noise(0.05, 0.08, i * 0.09, 1600)),
  /** Pool: ball on ball, cushion, pocket, cue strike. */
  click: (v = 1) => tone(2100, 0.02, "triangle", 0.035 * Math.min(1, Math.max(0.25, v))),
  cushion: () => tone(150, 0.06, "sine", 0.05),
  /** A wooden disc lands on wood. */
  clack: () => {
    tone(320, 0.05, "triangle", 0.09, 0, 150);
    noise(0.03, 0.07, 0, 1500);
    noise(0.02, 0.03, 0.09, 1700);
  },
  drop: () => tone(180, 0.16, "sine", 0.08, 0, 70),
  strike: (v = 1) => tone(900, 0.03, "triangle", 0.05 * Math.min(1, Math.max(0.3, v))),
};

/** The sounds of the road under and around the car, each from 0 to 1. */
export interface RoadSound {
  /** Over the kerb stones. */
  kerb: number;
  /** Over grass, sand or gravel. */
  rough: number;
  /** Along the barrier. */
  scrape: number;
  /** In another car's slipstream: the wind drops. */
  tow: number;
}
/** Top speed in each gear, as a share of the car's top speed. */
const GEARS = [0.2, 0.38, 0.58, 0.8, 9];

/** The car while racing: an engine that changes gear, the wind, and the road. */
export const engine = (() => {
  let on: { a: AudioContext; osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode; hum: OscillatorNode; kerb: GainNode; hiss: AudioBufferSourceNode; wind: GainNode; rough: GainNode; scrape: GainNode } | null = null;
  let gear = 0;
  return {
    start() {
      if (on) return;
      const a = ac();
      if (!a) return;
      const low = (hz: number, type: BiquadFilterType = "lowpass") => {
        const f = a.createBiquadFilter();
        f.type = type;
        f.frequency.value = hz;
        return f;
      };
      const out = () => {
        const g = a.createGain();
        g.gain.value = 0;
        g.connect(a.destination);
        return g;
      };
      const osc = a.createOscillator(), osc2 = a.createOscillator(), hum = a.createOscillator();
      osc.type = "sawtooth";
      osc2.type = "square";
      hum.type = "square";
      hum.frequency.value = 30;
      const [gain, kerb, wind, rough, scrape] = [out(), out(), out(), out(), out()];
      const lp = low(900);
      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(gain);
      hum.connect(low(260)).connect(kerb);
      const buf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const hiss = a.createBufferSource();
      hiss.buffer = buf;
      hiss.loop = true;
      hiss.connect(low(900, "bandpass")).connect(wind);
      hiss.connect(low(190)).connect(rough);
      hiss.connect(low(3200, "bandpass")).connect(scrape);
      for (const x of [osc, osc2, hum, hiss]) x.start();
      gear = 0;
      on = { a, osc, osc2, gain, hum, kerb, hiss, wind, rough, scrape };
    },
    /** `speed` is a share of the car's top speed; a boost goes past 1. */
    set(speed: number, throttle: boolean, road: RoadSound = { kerb: 0, rough: 0, scrape: 0, tow: 0 }) {
      if (!on) return;
      const t = on.a.currentTime;
      while (gear < 4 && speed > GEARS[gear]) gear++;
      while (gear > 0 && speed < GEARS[gear - 1] - 0.04) gear--;
      // The note climbs through each gear, then drops back a little for the next.
      const from = gear ? GEARS[gear - 1] : 0, to = gear === 4 ? 1.1 : GEARS[gear];
      const f = 62 + gear * 14 + Math.min(1.4, (speed - from) / (to - from)) * (62 + gear * 9);
      on.osc.frequency.setTargetAtTime(f, t, 0.045);
      on.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.045);
      on.gain.gain.setTargetAtTime(throttle ? 0.045 : 0.024, t, 0.08);
      on.hum.frequency.setTargetAtTime(14 + speed * 26, t, 0.05);
      on.kerb.gain.setTargetAtTime(road.kerb * 0.09 * Math.min(1, speed * 2), t, 0.03);
      on.rough.gain.setTargetAtTime(road.rough * 0.3 * Math.min(1, speed * 3), t, 0.05);
      on.scrape.gain.setTargetAtTime(road.scrape * 0.07, t, 0.03);
      on.wind.gain.setTargetAtTime(Math.max(0, speed - 0.6) ** 2 * 0.22 * (1 - 0.6 * road.tow), t, 0.15);
    },
    stop() {
      if (!on) return;
      try {
        for (const x of [on.osc, on.osc2, on.hum, on.hiss]) x.stop();
        for (const x of [on.gain, on.kerb, on.wind, on.rough, on.scrape]) x.disconnect();
      } catch {
        /* already stopped */
      }
      on = null;
    },
  };
})();
