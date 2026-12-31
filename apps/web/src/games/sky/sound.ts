/*
 * Sky Rush sounds, all made here. One rule matters most: the water has its own sound and shares
 * nothing with rock, wood or metal. Water is made of many short bubbles whose pitch rises, a soft
 * low push and a hiss that fades in; nothing in it rings. Water also never makes the engine
 * stutter: that sound belongs to damage. In the water the engine is only duller and a little lower.
 */
const { sin, exp, PI, min, max, pow, abs } = Math;
export type Hit = "rock" | "grass" | "wood" | "metal";
/** Where it is heard from: pan -1 left to 1 right, far 0 near to 1 gone. */
export interface Place { pan: number; far: number }
const HERE: Place = { pan: 0, far: 0 };
let seed = 7; const rnd = () => (seed = (Math.imul(seed, 48271) >>> 0) % 2147483647) / 2147483647;

/** Bubbles into a buffer: each a short, damped tone that slides up as the bubble nears the surface. */
function bubbles(d: Float32Array, sr: number, n: number, when: () => number, low: number, high: number, loud: number) { for (let i = 0; i < n; i++) { const f = low * pow(high / low, pow(rnd(), 1.25)), t0 = when(), life = 0.012 + 7 / f, a = loud * (0.35 + 0.65 * rnd()) * pow(low / f, 0.35), slide = 1.5 + rnd() * 3.5, o = Math.floor(t0 * sr), m = Math.floor(life * 5 * sr); let ph = rnd() * 6.28; for (let k = 0; k < m && o + k < d.length; k++) { const t = k / sr; ph += (2 * PI * f * (1 + slide * t)) / sr; if (o + k >= 0) d[o + k] += a * sin(ph) * exp(-t / life) * min(1, t / 0.0025); } } }
/** Noise through two gentle low-pass steps, so that it is a hush and not a hiss. */
function hush(d: Float32Array, sr: number, cut: (t: number) => number, vol: (t: number) => number) { let a = 0, b = 0, h = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, k = 1 - exp((-2 * PI * cut(t)) / sr); a += (rnd() * 2 - 1 - a) * k; b += (a - b) * k; h += (b - h) * 0.012; d[i] += (b - h) * vol(t); } }
const level = (d: Float32Array, to: number) => { let m = 0; for (const v of d) m = max(m, abs(v)); for (let i = 0; i < d.length; i++) d[i] *= to / (m || 1); return d; };
/** A plane meets the water. hard 0: a light touch. 1: nearly a crash. */
export function splashData(sr: number, hard: number, nth: number) { seed = 100 + nth * 31 + Math.round(hard * 10); const len = 0.55 + hard * 1.1, d = new Float32Array(Math.floor(len * sr)), rise = 0.034 - 0.012 * hard; hush(d, sr, (t) => 900 + 2300 * exp(-t * (7 - 3 * hard)), (t) => (1.5 + 1.6 * hard) * (1 - exp(-t / rise)) * exp(-t / (0.13 + 0.26 * hard))); if (hard > 0.15) { let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; ph += (2 * PI * (48 + 46 * exp(-t * 16))) / sr; d[i] += sin(ph) * 0.95 * hard * (1 - exp(-t / 0.014)) * exp(-t / 0.12); } } bubbles(d, sr, Math.round(40 + 150 * hard), () => 0.02 + pow(rnd(), 1.7) * (len - 0.14), 420, 2300, 0.075 + 0.03 * hard); for (let i = 0; i < d.length; i++) d[i] *= min(1, (d.length - i) / (0.08 * sr)); return level(d, 0.42 + 0.5 * hard); }
/** Water under a skimming plane: one long, even sound that loops without a seam. */
export function skimData(sr: number) { seed = 77; const n = Math.floor(2.4 * sr), x = Math.floor(0.4 * sr), raw = new Float32Array(n + x); hush(raw, sr, (t) => 1500 + 260 * sin(t * 5.2), (t) => 1.5 + 0.22 * sin(t * 8.6)); hush(raw, sr, (t) => 4300 + 500 * sin(t * 3.1), (t) => 0.30 + 0.08 * sin(t * 6.3 + 1)); bubbles(raw, sr, 420, () => rnd() * 2.75, 500, 2400, 0.05); const d = new Float32Array(n); for (let i = 0; i < n; i++) { const k = i / x; d[i] = i < x ? raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k) : raw[i]; } return level(d, 0.5); }
export function roarData(sr: number) { seed = 55; const n = Math.floor(3 * sr), x = Math.floor(0.5 * sr), raw = new Float32Array(n + x); hush(raw, sr, () => 620, () => 1); hush(raw, sr, () => 2100, () => 0.22); const d = new Float32Array(n); for (let i = 0; i < n; i++) { const k = i / x; d[i] = i < x ? raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k) : raw[i]; } return level(d, 0.6); }
/** Everything that is not water. */
export function hitData(sr: number, of: Hit) { seed = 300 + of.length; const len = { rock: 0.42, grass: 0.4, wood: 0.34, metal: 0.9 }[of], d = new Float32Array(Math.floor(len * sr)); const ring = (f: number, a: number, life: number) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] += a * sin(2 * PI * f * t) * exp(-t / life) * min(1, t / 0.0015); } };
  if (of === "rock") { hush(d, sr, (t) => 1500 * exp(-t * 9) + 260, (t) => 3.2 * exp(-t / 0.075) * min(1, t / 0.003)); ring(82, 0.7, 0.07); for (let k = 0; k < 9; k++) { const o = Math.floor((0.05 + rnd() * 0.26) * sr), a = 0.1 + rnd() * 0.12; for (let i = 0; i < 260 && o + i < d.length; i++) d[o + i] += (rnd() * 2 - 1) * a * exp(-i / 60); } }
  if (of === "grass") hush(d, sr, () => 1300, (t) => 2 * exp(-t / 0.13) * min(1, t / 0.02));
  if (of === "wood") { let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; ph += (2 * PI * (74 + 90 * exp(-t * 60))) / sr; d[i] += 1.1 * sin(ph) * exp(-t / 0.05) * min(1, t / 0.002); } hush(d, sr, (t) => 900 * exp(-t * 14) + 220, (t) => 2.6 * exp(-t / 0.035) * min(1, t / 0.0015)); for (let k = 0; k < 4; k++) { const o = Math.floor((0.03 + rnd() * 0.14) * sr); for (let i = 0; i < 180 && o + i < d.length; i++) d[o + i] += (rnd() * 2 - 1) * 0.16 * exp(-i / 34); } }
  if (of === "metal") { for (const [f, a, l] of [[523, 0.5, 0.3], [811, 0.4, 0.26], [1397, 0.3, 0.2], [2203, 0.22, 0.13], [3119, 0.12, 0.08]]) ring(f, a, l); hush(d, sr, () => 2500, (t) => 1.5 * exp(-t / 0.02) * min(1, t / 0.002)); }
  for (let i = 0; i < d.length; i++) d[i] *= min(1, (d.length - i) / (0.05 * sr)); return level(d, 0.8); }

/** A big animal pushes through the water: a swell that comes and goes, with a low roll under it. */
export function surgeData(sr: number) { seed = 91; const len = 1.9, d = new Float32Array(Math.floor(len * sr)), up = (t: number) => pow(sin(PI * min(1, pow(t / len, 0.75))), 1.6); hush(d, sr, (t) => 420 + 900 * up(t), (t) => 2.4 * up(t)); bubbles(d, sr, 60, () => 0.3 + rnd() * 1.2, 260, 900, 0.05); let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; ph += (2 * PI * (44 + 8 * sin(t * 5))) / sr; d[i] += 0.5 * sin(ph) * up(t); } return level(d, 0.8); }
/** Air that rushes past when something was close. */
export function passData(sr: number) { seed = 47; const len = 0.5, d = new Float32Array(Math.floor(len * sr)); hush(d, sr, (t) => 700 + 2600 * exp(-(((t - 0.16) / 0.1) ** 2)), (t) => 2 * exp(-(((t - 0.18) / 0.11) ** 2))); return level(d, 0.7); }

/** A gun shot and the tap of a hit: noise with a short body, no ringing. */
export function shotData(sr: number, tap = false) { seed = tap ? 811 : 809; const d = new Float32Array(Math.floor((tap ? 0.07 : 0.13) * sr)); hush(d, sr, (t) => (tap ? 1100 : 2600) * exp(-t * 30) + 240, (t) => 2.6 * exp(-t / (tap ? 0.012 : 0.022)) * min(1, t / 0.0008)); let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; ph += (2 * PI * ((tap ? 170 : 120) + 160 * exp(-t * 90))) / sr; d[i] += 0.9 * sin(ph) * exp(-t / 0.025) * min(1, (d.length - i) / 200); } return level(d, 0.8); }
export class Sound {
  c: BaseAudioContext | null = null; out!: GainNode; on = true; log: string[] = [];
  private eng: OscillatorNode[] = []; private eg!: GainNode; private ef!: BiquadFilterNode; private wg!: GainNode; private wf!: BiquadFilterNode; private sg!: GainNode; private sr!: AudioBufferSourceNode; private rg!: GainNode; private rp!: StereoPannerNode; private bank: Record<string, AudioBuffer> = {}; private nth = 0;
  start(ctx?: BaseAudioContext) {
    if (this.c) return void (this.c as AudioContext).resume?.(); try { this.c = ctx ?? new AudioContext(); } catch { return; }
    const c = this.c, sr = c.sampleRate, keep = (k: string, d: Float32Array) => { const b = c.createBuffer(1, d.length, sr); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); this.bank[k] = b; return b; }; this.out = c.createGain(); this.out.gain.value = this.on ? 0.5 : 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 6; this.out.connect(lim); lim.connect(c.destination);
    for (const [i, h] of [0, 0.35, 0.7, 1].entries()) for (const k of [0, 1, 2]) keep(`s${i}${k}`, splashData(sr, h, k)); for (const k of ["rock", "grass", "wood", "metal"] as const) keep(k, hitData(sr, k)); keep("surge", surgeData(sr)); keep("pass", passData(sr)); keep("gun", shotData(sr)); keep("tap", shotData(sr, true)); const loop = (b: AudioBuffer, to: AudioNode) => { const n = c.createBufferSource(); n.buffer = b; n.loop = true; n.connect(to); n.start(); return n; }, gain = (v = 0) => { const g = c.createGain(); g.gain.value = v; g.connect(this.out); return g; };
    this.sg = gain(); this.sr = loop(keep("skim", skimData(sr)), this.sg); this.rg = gain(); this.rp = c.createStereoPanner(); this.rp.connect(this.rg); const roar = keep("roar", roarData(sr)); loop(roar, this.rp);
    // a propeller engine: three steady waves behind a filter
    this.eg = gain(); this.ef = c.createBiquadFilter(); this.ef.type = "lowpass"; this.ef.frequency.value = 600; this.ef.connect(this.eg); for (const [t, k] of [["sawtooth", 1], ["triangle", 0.5], ["sawtooth", 2.01]] as const) { const o = c.createOscillator(), g = c.createGain(); o.type = t; g.gain.value = k === 1 ? 0.11 : k < 1 ? 0.13 : 0.035; o.frequency.value = 80 * k; o.connect(g); g.connect(this.ef); o.start(); this.eng.push(o); }
    this.wg = gain(); this.wf = c.createBiquadFilter(); this.wf.type = "bandpass"; this.wf.Q.value = 0.5; this.wf.connect(this.wg); loop(roar, this.wf).playbackRate.value = 1.7;
  }
  /** Called for every picture. cough: the engine is damaged, by a hit or by a rock. water: 1 while the plane is in the water or has just left it, 0 when dry. */
  run(q: { v: number; boost: boolean; low: number; on: boolean; wet: boolean; cough: boolean; water: number; fall: Place }) {
    if (!this.c) return; const t = this.c.currentTime, sput = q.cough ? 0.62 + 0.3 * sin(t * 47) : 1, in_ = q.cough ? 0 : q.water, f = (52 * (q.cough ? 0.8 : 1) + q.v * 0.5 + (q.boost ? 15 : 0)) * (1 - 0.07 * in_); this.eng.forEach((o, i) => o.frequency.setTargetAtTime(f * [1, 0.5, 2.01][i], t, 0.08)); this.ef.frequency.setTargetAtTime((380 + q.v * 5 + (q.boost ? 600 : 0)) * (1 - 0.45 * in_), t, in_ ? 0.06 : 0.25); this.eg.gain.setTargetAtTime(q.on ? 0.46 * sput * (1 - 0.18 * in_) : 0, t, q.cough ? 0.03 : 0.12);
    this.wf.frequency.setTargetAtTime(420 + q.v * 9 + q.low * 500, t, 0.1); this.wg.gain.setTargetAtTime(q.on ? 0.06 + (q.v / 100) * 0.2 + q.low * 0.12 : 0, t, 0.12); this.sg.gain.setTargetAtTime(q.on && q.wet ? 0.62 : 0, t, q.wet ? 0.05 : 0.13); this.sr.playbackRate.setTargetAtTime(0.75 + q.v / 260, t, 0.1); this.rg.gain.setTargetAtTime(q.on ? 0.75 * pow(1 - min(1, q.fall.far), 2) : 0, t, 0.15); this.rp.pan.setTargetAtTime(q.fall.pan * 0.8, t, 0.15);
  }
  private play(k: string, g: number, at: Place, rate = 1) { if (!this.c || at.far >= 1) return; this.log.push(k); if (this.log.length > 60) this.log.shift(); const c = this.c, n = c.createBufferSource(), a = c.createGain(), p = c.createStereoPanner(); n.buffer = this.bank[k]; n.playbackRate.value = rate; a.gain.value = g * pow(1 - at.far, 1.6); p.pan.value = max(-1, min(1, at.pan)) * 0.85; n.connect(a); a.connect(p); p.connect(this.out); n.start(); }
  /** Only for water. Three takes of each size, never at quite the same speed. */
  splash(hard: number, at = HERE) { this.play(`s${hard < 0.15 ? 0 : hard < 0.55 ? 1 : hard < 0.85 ? 2 : 3}${this.nth++ % 3}`, 0.55 + 0.45 * hard, at, 0.92 + (this.nth % 7) * 0.028); }
  hit(of: Hit, at = HERE, g = 0.7) { this.play(of, g, at, 0.95 + (this.nth++ % 4) * 0.035); }
  tone(f: number, d = 0.16, g = 0.18, at = 0, type: OscillatorType = "sine", to = f) { if (!this.c) return; const c = this.c, t = c.currentTime + at, o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + d); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 0.014); a.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(a); a.connect(this.out); o.start(t); o.stop(t + d + 0.05); }
  /** One round from the guns: short, dry, low. Far guns are soft. */
  gun(at = HERE) { this.play("gun", at.far > 0 ? 0.3 : 0.42, at, 0.92 + (this.nth++ % 5) * 0.04); }
  /** Rounds arriving on a plane: dull taps. */
  tap(g: number, high = 1) { this.play("tap", g, HERE, high); }
  boom(at = HERE) { this.splash(1, at); this.play("rock", 0.8, at, 0.6); this.play("tap", 0.7, at, 0.4); }
  /** Armed race: a dull pop and air rushing away; a shield; a beep that warns. */
  shot(at = HERE) { this.hit("grass", at, 0.55); if (at.far < 0.9) this.tone(210, 0.2, 0.2 * (1 - at.far), 0, "triangle", 70); }
  shield() { this.tone(523, 0.3, 0.1, 0, "sine", 587); this.tone(784, 0.35, 0.07, 0.04, "sine", 880); }
  beep(soon: boolean) { this.tone(soon ? 1046 : 880, 0.07, 0.13, 0, "triangle"); }
  /** A shark comes up and swims fast: the water it pushes, nothing else. */
  surge(at = HERE) { this.play("surge", 0.85, at, 0.95 + (this.nth++ % 3) * 0.05); }
  /** Something was close. */
  pass(at = HERE) { this.play("pass", 0.5, at, 0.94 + (this.nth++ % 4) * 0.05); }
  mute(on: boolean) { this.on = !on; if (this.c) this.out.gain.setTargetAtTime(on ? 0 : 0.5, this.c.currentTime, 0.03); }
}
