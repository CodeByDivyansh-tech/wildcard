/*
 * Everything a driver sees, hears and touches: camera, buttons, sounds, the
 * small map and the numbers. It decides nothing. Someone else gives it the
 * state of the round (the server's news, or a match on this device).
 */
import * as THREE from "three";
import { Rumble as R } from "@toli/shared";
import { makeLook, type Pose, type Stage } from "./look";
import { PAINTS } from "./paints";
import "./rumble.css";

export type Graphics = "auto" | "low" | "medium" | "high";
export interface Spot { x: number; z: number; h: number }
export interface Frame {
  s: R.State;
  /** Where each truck is in this picture. */
  at: Spot[];
  /** Seconds since the last picture. */
  dt: number;
  stage: "count" | "play" | "still";
  /** Seconds until the start, while counting down. */
  count: number;
}
export interface PlayOptions {
  /** Which truck is yours, or -1 when you only watch. */
  me: number;
  names: string[];
  /** Number of the paint of each truck. */
  paints: number[];
  graphics: Graphics;
  autoGas: boolean;
  muted: boolean;
  /** Where the pictures are kept. */
  files?: string;
  /** The keyboard belongs to the game now. */
  keysOn?: () => boolean;
  onProgress?: (text: string) => void;
  onLost?: () => void;
}
const BUDGET = [0.55e6, 1.0e6, 2.3e6];
const TIERS = { low: 0, medium: 1, high: 2 } as const;
export const isTouch = () => matchMedia("(pointer: coarse)").matches;
const GIFT = ["", "Magnet", "Shield"];
const ease = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const wrap = (d: number) => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

/* ---------- sound: made here, no files ---------- */
class Noise {
  private ac: AudioContext | null = null;
  private out!: GainNode;
  private motor: { o: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;
  private hiss: AudioBuffer | null = null;
  muted = false;
  wake() {
    if (this.ac) return void (this.ac.state === "suspended" && this.ac.resume().catch(() => {}));
    try {
      const ac = (this.ac = new AudioContext()); this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.5; this.out.connect(ac.destination);
      const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = "sawtooth"; o.frequency.value = 45; f.type = "lowpass"; f.frequency.value = 260; g.gain.value = 0; o.connect(f).connect(g).connect(this.out); o.start(); this.motor = { o, f, g };
    } catch { this.ac = null; }
  }
  mute(m: boolean) { this.muted = m; if (this.ac) this.out.gain.value = m ? 0 : 0.5; }
  tone(freq: number, len: number, vol: number, type: OscillatorType = "sine", to = freq) {
    if (!this.ac || this.muted) return; const o = this.ac.createOscillator(), g = this.ac.createGain(), t = this.ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len);
  }
  rush(len: number, vol: number, freq: number) {
    const ac = this.ac; if (!ac || this.muted) return;
    if (!this.hiss) { this.hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = this.hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = this.hiss; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 0.7; g.gain.setValueAtTime(Math.max(0.002, vol), t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 0.5); s.stop(t + len);
  }
  crash(p: number) { this.rush(0.28, Math.min(1, p / 26), 700); this.tone(95, 0.22, Math.min(0.9, p / 28), "triangle", 38); }
  horn(n = 1) { for (const f of [196, 247, 294]) this.tone(f, 0.9 * n, 0.16, "sawtooth", f); }
  engine(speed: number, on: boolean) { const m = this.motor, t = this.ac?.currentTime ?? 0; if (!m) return; m.g.gain.setTargetAtTime(on ? 0.09 + speed * 0.003 : 0, t, 0.08); m.o.frequency.setTargetAtTime(42 + speed * 3.2, t, 0.06); m.f.frequency.setTargetAtTime(220 + speed * 22, t, 0.08); }
  close() { this.ac?.close().catch(() => {}); this.ac = null; this.motor = null; }
}
const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms); } catch { /* not on this phone */ } };

const HUD = `<canvas class="rr-view" aria-label="The arena, seen from behind your truck"></canvas>
<div class="rr-hud">
  <ol class="rr-board" aria-label="Scrap"></ol>
  <div class="rr-clock"><b data-testid="rumble-time">75</b><span></span></div>
  <canvas class="rr-map" role="img" aria-label="Small map: you, your rivals, scrap and the next drop"></canvas>
  <div class="rr-mine"><b data-testid="rumble-scrap">5</b><span>scrap</span><i aria-hidden="true"></i></div>
  <p class="rr-power" hidden><b></b><span></span></p>
  <p class="rr-say" role="status"></p>
  <span class="rr-arrow rr-drop" aria-hidden="true"><i></i>drop</span><span class="rr-arrow rr-lead" aria-hidden="true"><i></i>leader</span>
  <div class="rr-pads"><div>
    <button type="button" data-key="left" aria-label="Steer left"><svg viewBox="0 0 24 24"><path d="M15 4 7 12l8 8"/></svg></button>
    <button type="button" data-key="right" aria-label="Steer right"><svg viewBox="0 0 24 24"><path d="m9 4 8 8-8 8"/></svg></button></div><div>
    <button type="button" data-key="back">BACK</button><button type="button" data-key="gas">GAS</button><button type="button" data-key="ram" class="rr-ram"><span>RAM</span></button></div></div>
</div><p class="rr-wait" role="status">Loading…</p>`;
const KEY: Record<string, string> = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "gas", KeyW: "gas", ArrowDown: "back", KeyS: "back", Space: "ram" };

export class Play {
  readonly ready: Promise<void>;
  /** The picture is there and the round can be seen. */
  loaded = false;
  readonly pace = { n: 0, t: 0, all: 0, time: 0, slow: 0 };
  tier = 0;
  sharp = 1;
  look: Stage | null = null;
  private gone = false;
  private noise = new Noise();
  private $ = <T extends HTMLElement = HTMLElement>(q: string) => this.root.querySelector(q) as T;
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private touch = isTouch();
  private down = new Set<string>();
  private keys = new Set<string>();
  private bend = 0;
  private poses: Array<Pose & { jolt: number; was: number; puff: number; shown: number }> = [];
  private colors: THREE.Color[];
  private cam = { x: 0, z: 0, h: 0, fresh: true, a: 0 };
  private beam = 0;
  private hook = -4;
  private clock = 0;
  private settle = 1.5;
  private shake = 0;
  private sayT = 0;
  private popT = 0;
  private popN = 0;
  private boardAt = 0;
  private mapAt = 0;
  private storm = 0;
  private lastCount = 9;
  private wide = 1;
  private high = 1;
  private place = "";
  private off: Array<() => void> = [];
  private s: R.State | null = null;
  /** For tests and pictures: look from here instead. */
  fixed: { at: [number, number, number]; to: [number, number, number]; fov: number } | null = null;

  constructor(readonly root: HTMLElement, private o: PlayOptions) {
    root.classList.add("rumble"); root.innerHTML = HUD; (root as HTMLElement & { play?: Play }).play = this; this.noise.muted = o.muted; this.colors = o.paints.map((p) => new THREE.Color(PAINTS[p % 8]));
    this.poses = o.names.map(() => ({ x: 0, y: 0, z: 0, h: 0, lean: 0, dip: 0, steer: 0, roll: 0, scrap: 0, brake: false, show: false, power: 0, jolt: 0, was: 0, puff: 0, shown: 0 }));
    this.listen(); this.setAutoGas(o.autoGas); this.root.toggleAttribute("data-watch", o.me < 0);
    const wait = this.$(".rr-wait"), tell = (t: string) => { wait.textContent = t; o.onProgress?.(t); };
    this.ready = makeLook(this.$<HTMLCanvasElement>(".rr-view"), tell, o.files, () => this.gone).then((l) => {
      if (this.gone) return l.dispose();
      this.look = l; this.useTier(this.chosen());
    }, (e) => { tell("This device could not start the 3D arena. Try another browser."); throw e; });
  }

  /* ---------- settings ---------- */
  private chosen() { return this.o.graphics === "auto" ? (this.touch ? 1 : 2) : TIERS[this.o.graphics]; }
  setGraphics(g: Graphics) { if (g === this.o.graphics) return; this.o.graphics = g; if (this.look) this.useTier(this.chosen()); }
  setMuted(m: boolean) { this.noise.mute(m); }
  setAutoGas(on: boolean) { this.o.autoGas = on; this.$("[data-key=gas]").hidden = on; }
  setNames(n: string[]) { this.o.names = n; this.boardAt = 0; }
  private useTier(n: number) { this.tier = n; this.sharp = 1; this.look!.setQuality(n); this.settle = 1.5; this.size(); }
  private size() {
    const w = (this.wide = this.root.clientWidth || 1), h = (this.high = this.root.clientHeight || 1), r = this.root; r.toggleAttribute("data-tall", h > w); r.toggleAttribute("data-narrow", w < 520); r.toggleAttribute("data-low", h < 430); r.toggleAttribute("data-pads", this.touch);
    if (this.look) { const k = Math.min(devicePixelRatio || 1, 2, Math.sqrt((BUDGET[this.tier] * this.sharp) / (w * h))); this.look.resize(w * k, h * k); }
  }
  /** Draws less when the device can't keep up. */
  private measure(raw: number) {
    if (raw > 0.6) return; const p = this.pace;
    if (this.settle > 0) { this.settle -= raw; p.n = p.t = 0; return; }
    p.n++; p.t += raw; p.all++; p.time += raw; if (raw > 0.034) p.slow++; if (p.t < 1.6) return;
    const fps = p.n / p.t; p.n = p.t = 0; if (fps >= 46) return;
    if (this.o.graphics === "auto" && this.tier > 0 && (fps < 24 || this.sharp < 0.62)) this.useTier(this.tier - 1);
    else if (this.sharp > 0.45) { this.sharp *= 0.76; this.settle = 0.4; this.size(); }
  }
  get smoothness() { const p = this.pace; return { fps: p.time ? Math.round(p.all / p.time) : 0, slow: Math.round((100 * p.slow) / Math.max(1, p.all)), graphics: (["low", "medium", "high"] as const)[this.tier], sharp: this.sharp }; }

  /* ---------- hands ---------- */
  private listen() {
    const on = <K extends keyof WindowEventMap>(t: Window | Document | HTMLElement, k: K, f: (e: WindowEventMap[K]) => void, opt?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, opt); this.off.push(() => t.removeEventListener(k, f as EventListener, opt)); };
    const mine = () => this.o.keysOn?.() ?? true;
    on(window, "keydown", (e) => { const k = KEY[e.code]; if (!k || !mine()) return; if ((e.target as HTMLElement)?.closest?.("input,textarea,select,[role=dialog]")) return; this.noise.wake(); this.keys.add(k); e.preventDefault(); });
    on(window, "keyup", (e) => void this.keys.delete(KEY[e.code]));
    // Every finger is followed by itself, and may roll from one button to the next.
    const pads = this.$(".rr-pads"), all = [...pads.querySelectorAll("button")], fingers = new Map<number, HTMLElement | null>();
    const near = (x: number, y: number, reach: number) => { let best: HTMLElement | null = null, d = reach; for (const b of all) { if (!b.offsetWidth) continue; const r = b.getBoundingClientRect(), a = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); if (a < d) [best, d] = [b, a]; } return best; };
    const show = () => { this.down.clear(); for (const b of fingers.values()) if (b) this.down.add(b.dataset.key!); for (const b of all) b.toggleAttribute("data-on", this.down.has(b.dataset.key!)); };
    on(this.root, "pointerdown", (e) => { this.noise.wake(); const b = near(e.clientX, e.clientY, 16); if (!b) return; e.preventDefault(); fingers.set(e.pointerId, b); show(); });
    on(window, "pointermove", (e) => { if (!fingers.has(e.pointerId)) return; const b = near(e.clientX, e.clientY, 80); if (b !== fingers.get(e.pointerId)) { fingers.set(e.pointerId, b); show(); } });
    for (const n of ["pointerup", "pointercancel"] as const) on(window, n, (e) => { if (fingers.delete(e.pointerId)) show(); });
    const drop = () => { fingers.clear(); this.keys.clear(); show(); }; this.letGo = drop; on(window, "blur", drop);
    on(this.root, "contextmenu", (e) => e.preventDefault());
    on(this.root, "touchmove", (e) => e.cancelable && e.preventDefault(), { passive: false });
    on(document, "visibilitychange" as never, () => document.hidden && drop());
    const lost = (e: Event) => { e.preventDefault(); if (!this.gone) this.o.onLost?.(); }; const view = this.$(".rr-view"); view.addEventListener("webglcontextlost", lost); this.off.push(() => view.removeEventListener("webglcontextlost", lost));
    const ro = new ResizeObserver(() => this.size()); ro.observe(this.root); this.off.push(() => ro.disconnect());
  }
  letGo = () => {};
  /** Call once for every step of 1/30 s. */
  controls(): R.Controls {
    const on = (k: string) => this.down.has(k) || this.keys.has(k), want = (on("right") ? -1 : 0) + (on("left") ? 1 : 0);
    // A button is all or nothing, a wheel is not: it takes a tenth of a second to turn.
    this.bend += Math.max(-0.32, Math.min(0.32, want - this.bend));
    return { steer: Math.round(this.bend * 100) / 100, go: on("back") ? -1 : on("gas") || (this.o.autoGas && this.touch) ? 1 : 0, ram: on("ram") };
  }

  /* ---------- telling ---------- */
  say(t: string, sec = 1.6) { this.$(".rr-say").textContent = t; this.sayT = sec; }
  private pop(n: number) { this.popN = this.popT > 0 && Math.sign(this.popN) === Math.sign(n) ? this.popN + n : n; this.popT = 0.55; const p = this.$(".rr-mine i"); p.textContent = this.popN > 0 ? `+${this.popN}` : `−${-this.popN}`; p.className = ""; void p.offsetWidth; p.className = this.popN > 0 ? "up" : "down"; }
  /** Something happened in the round. `quiet`: show it, but say nothing. */
  told(e: R.Event, s: R.State, quiet = false) {
    const l = this.look; if (!l || !this.loaded) return;
    const { me, names } = this.o, n = this.noise, floor = (x: number) => R.floorAt(s.plan, x), truck = (id: number) => this.poses[id];
    const far = (x: number, z: number) => { const c = this.poses[me] ?? this.poses[Math.max(0, s.leader)]; return c ? Math.hypot(x - c.x, z - c.z) : 99; };
    switch (e.k) {
      case "hit": truck(e.on).jolt = Math.min(1, e.power / 26); l.spark(e.x, floor(e.x) + 0.8, e.z, Math.min(46, 8 + e.power * 1.5)); l.dust(e.x, e.z, 5, 3); if (quiet) return;
        if (e.by === me) { n.crash(e.power); buzz(35); this.say(e.lost >= 6 ? `Big hit! ${names[e.on]} lost ${e.lost}` : `${names[e.on]} lost ${e.lost}`, 1.2); this.shake = Math.max(this.shake, 0.6); }
        else if (e.on === me) { n.crash(e.power * 1.2); buzz([60, 30, 60]); this.pop(-e.lost); this.shake = 1; }
        else { const f = far(e.x, e.z); if (f < 26) n.crash(e.power * (1 - f / 26) * 0.6); }
        return;
      case "block": l.spark(e.x, floor(e.x) + 1.2, e.z, 30); if (quiet) return; if (far(e.x, e.z) < 30) { n.tone(1400, 0.35, 0.22, "triangle", 500); n.crash(12); } if (e.on === me) { this.say("Your shield took the hit!", 1.4); buzz(40); this.shake = 0.6; } else if (e.by === me) this.say(`${names[e.on]} had a shield`, 1.4); return;
      case "bump": l.spark(e.x, floor(e.x) + 0.6, e.z, Math.min(16, e.power * 0.7)); if (!quiet && e.id === me) { n.rush(0.12, Math.min(0.6, e.power / 40), 400); this.shake = Math.max(this.shake, 0.3); } return;
      case "grab": if (!quiet && e.id === me) { n.tone(880 + Math.random() * 240, 0.09, 0.2, "triangle", e.n > 1 ? 2300 : 1500); this.pop(e.n); } return;
      case "gift": if (!quiet && e.id === me) { this.say(e.gift === 1 ? "Magnet! Scrap comes to you" : "Shield! It takes one hit for you", 2); n.tone(520, 0.12, 0.2, "triangle"); n.tone(780, 0.22, 0.18, "triangle", 1040); buzz(30); } return;
      case "ram": { const c = truck(e.id); l.dust(c.x - Math.sin(c.h) * 2, c.z - Math.cos(c.h) * 2, 7, 3.5, 0.8); if (!quiet && e.id === me) { n.rush(0.5, 0.45, 1500); n.tone(120, 0.5, 0.25, "sawtooth", 320); } return; }
      case "splash": { const c = truck(e.id); if (s.plan.place === "hall") l.spray(c.x, -0.2, c.z, 26, 6); else l.dust(c.x, c.z, 10, 3); if (quiet) return; n.rush(0.6, e.id === me ? 0.8 : 0.25, s.plan.place === "hall" ? 500 : 180); if (e.id === me) { this.say(`${s.plan.place === "hall" ? "In the dock" : "In the hold"}! ${e.lost} scrap lost`); buzz(150); } return; }
      case "drop": l.dust(e.x, e.z, 9, 4, 1); if (!quiet) n.rush(0.35, 0.3, 260); return;
      case "trouble": if (!quiet) { n.horn(0.8); this.say(s.plan.place === "ship" ? "The storm is here! Hold on" : "The water is rising! Go to the high side", 3); } return;
      case "gold": if (!quiet) { n.tone(660, 0.12, 0.22); n.tone(990, 0.3, 0.2); this.say("Gold time! Scrap counts double", 2.4); } return;
      case "lead": if (!quiet && e.id === me && s.t > 3) { this.say("You are in the lead!"); n.tone(660, 0.12, 0.2); n.tone(990, 0.2, 0.16); } return;
    }
  }
  horn() { this.noise.horn(1.2); buzz(200); }

  /* ---------- one picture ---------- */
  /** Moves everyone to the place of this round. The first time its light has to be loaded. */
  async enter(plan: R.RoundPlan) {
    await this.ready; if (this.gone || !this.look) return; const key = `${plan.place}:${plan.columns.join()}`;
    if (key !== this.place) { this.place = key; await this.look.setPlace(plan); }
    if (this.gone) return; this.settle = 1.5; this.cam.fresh = true; this.beam = 0; this.hook = -4; for (const p of this.poses) p.jolt = p.lean = p.dip = 0;
    this.loaded = true; this.root.setAttribute("data-loaded", ""); this.$(".rr-wait").hidden = true;
  }
  private title = "";
  setTitle(t: string) { if (t !== this.title) this.$(".rr-clock span").textContent = this.title = t; }

  paint(f: Frame) {
    const l = this.look, { s, dt } = f; if (!l || !this.loaded || this.gone) return; this.s = s;
    if (f.stage === "play") this.measure(dt);
    const live = f.stage === "play", { me } = this.o; this.clock += this.calm ? dt * 0.3 : dt;
    const wet = R.waterAt(s), roll = R.rollAt(s), ship = s.plan.place === "ship"; this.storm += ((ship && s.t > s.plan.trouble ? 1 : 0) - this.storm) * ease(0.5, Math.max(dt, 0.0001));
    if (ship && s.t < s.plan.trouble - 1) this.storm = 0;
    this.poses.forEach((p, i) => {
      const c = s.trucks[i], a = f.at[i]; p.show = !!c && !!a; if (!c || !a) return;
      const gone = c.down > 0, v = c.vx * Math.sin(c.h) + c.vz * Math.cos(c.h), floor = R.floorAt(s.plan, a.x);
      p.x = a.x; p.z = a.z; p.h = a.h; p.y = gone ? floor - 0.3 - (1.5 - c.down) * 1.7 : floor;
      // Leans out of a turn, squats under gas, and rattles after a hit.
      const push = dt > 0 ? Math.max(-40, Math.min(40, (v - p.was) / dt)) : 0; p.was = v;
      p.shown += (-c.spin * v * 0.0021 - roll * Math.cos(a.h) * 0.8 - p.shown) * ease(8, dt); p.dip += ((c.ram > 0 ? -0.045 : 0) - push * 0.0011 - p.dip) * ease(7, dt); p.jolt = Math.max(0, p.jolt - dt * 2.6);
      p.lean = p.shown + Math.sin(p.jolt * 18) * p.jolt * 0.1; if (gone) p.dip = 0.45;
      p.roll = (p.roll + (v * dt) / 0.47) % 6.2832; p.steer += (Math.max(-0.5, Math.min(0.5, c.spin * 0.22)) - p.steer) * ease(12, dt); p.scrap = c.scrap; p.brake = push < -9; p.power = gone ? 0 : c.power;
      // Safe for a moment after a hit: it blinks.
      if (c.safe > 0 && s.t > 2 && live && Math.floor(s.t * 14) % 3 === 0) p.show = false;
      if ((p.puff -= dt) <= 0 && !gone && dt > 0) {
        const deep = wet - floor, bx = a.x - Math.sin(a.h) * 1.7, bz = a.z - Math.cos(a.h) * 1.7, speed = Math.abs(v);
        if (deep > 0.03 && speed > 5) { l.spray(bx, wet, bz, 3, Math.min(4, speed * 0.16)); p.puff = 0.09; }
        else if (R.inMud(s.plan, a.x, a.z) && speed > 4) { l.spray(bx, floor + 0.1, bz, 2, 3); p.puff = 0.1; }
        else if (c.ram > 0 || (speed > 12 && Math.abs(c.spin) > 1.7) || (s.plan.place === "yard" && speed > 16)) { l.dust(bx, bz, 1, 1.4, 0.7); p.puff = s.plan.place === "yard" ? 0.12 : 0.07; }
      }
    });
    const pieces: Parameters<Stage["draw"]>[0]["pieces"] = [], gifts: Parameters<Stage["draw"]>[0]["gifts"] = [];
    for (const b of s.bits) {
      const q = b.wait > 0 ? 1 - b.wait / (b.crane ? 0.35 : 0.55) : 1, x = b.fx + (b.x - b.fx) * q, z = b.fz + (b.z - b.fz) * q, y = R.floorAt(s.plan, x) + (b.crane ? (1 - q * q) * 5 : Math.sin(q * Math.PI) * 2.6);
      if (b.gift) gifts.push({ x, y, z, kind: b.gift }); else pieces.push({ id: b.id, x, y, z, a: (1 - q) * 9, b: (1 - q) * 5, s: 1.12 });
    }
    const m = s.marks[0]; if (m) { this.beam += (m.z - this.beam) * ease(1.7, dt); this.hook += (m.x - this.hook) * ease(1.7, dt); }
    if (m && m.at - s.t < 6.5) for (let i = 0; i < 9; i++) pieces.push({ id: i + 3, x: this.hook + Math.cos(i * 2.4) * 0.12 * (i % 5), y: 5.35 - (i % 4) * 0.2, z: this.beam + Math.sin(i * 2.4) * 0.12 * (i % 5), a: i * 1.3, b: i, s: 0.95 });
    const rings = s.marks.filter((r) => r.at - s.t < R.WARNING + 1.4).slice(0, 2).map((r) => ({ x: r.x, z: r.z, full: Math.max(0.02, Math.min(1, 1 - (r.at - s.t) / (R.WARNING + 1.4))) }));
    const own = this.poses[me] ?? null; this.film(s, own ?? this.poses[Math.max(0, s.leader)] ?? this.poses[0], own ? me : Math.max(0, s.leader), dt);
    l.draw({ trucks: this.poses, pieces, gifts, colors: this.colors, leader: s.leader, water: wet + (this.calm ? 0 : Math.sin(this.clock * 1.3) * 0.01), time: this.clock, rings, beam: this.beam, hook: this.hook, load: true, me: this.fixed ? null : (own ?? this.poses[Math.max(0, s.leader)]), lean: this.calm ? roll * 0.4 : roll, storm: this.storm, gold: R.goldTime(s) && !s.over }, dt);
    if (f.stage === "count") { const c = Math.ceil(f.count); if (c !== this.lastCount && c > 0 && c < 4) { this.say(String(c), 1.1); this.noise.tone(440, 0.12, 0.25); } this.lastCount = c; }
    else if (live && this.lastCount < 9) { this.lastCount = 9; this.say("Go!", 0.8); this.noise.tone(880, 0.3, 0.3); }
    this.numbers(s, dt); const c = s.trucks[me]; this.noise.engine(c ? Math.hypot(c.vx, c.vz) : 0, live && !!c);
  }
  /** The camera: 8 m behind and a little above, as in the design. */
  private film(s: R.State, p: Pose, id: number, dt: number) {
    const k = this.look!.cam, c = this.cam, t = s.trucks[id], tall = this.high > this.wide; if (this.fixed) { k.up.set(0, 1, 0); k.position.set(...this.fixed.at); k.lookAt(...this.fixed.to); k.fov = this.fixed.fov; return; } if (!t) return;
    if (c.fresh || Math.hypot(p.x - c.x, p.z - c.z) > 9) { c.h = p.h; c.fresh = false; }
    c.h += wrap(p.h + t.spin * 0.12 - c.h) * ease(5, dt); c.x = p.x; c.z = p.z;
    const back = tall ? 9.6 : 7.7, up = tall ? 4.9 : 3.35, y0 = R.floorAt(s.plan, p.x), j = this.calm ? 0 : this.shake * this.shake * 0.3, r = () => (Math.random() - 0.5) * j; this.shake = Math.max(0, this.shake - dt * 6.5);
    k.position.set(Math.max(-28, Math.min(28, p.x - Math.sin(c.h) * back)) + r(), y0 + up + r(), p.z - Math.cos(c.h) * back + r());
    // The camera stands on the deck too, and sways a little less than the ship.
    const sway = this.calm ? 0 : R.rollAt(s) * 0.35 * Math.cos(c.h); k.up.set(Math.cos(c.h) * Math.sin(sway), Math.cos(sway), -Math.sin(c.h) * Math.sin(sway)); k.lookAt(p.x + Math.sin(c.h) * 7, y0 + 1, p.z + Math.cos(c.h) * 7);
    k.fov += ((tall ? 66 : 56) + (t.ram > 0 && !this.calm ? 6 : 0) - k.fov) * ease(7, dt);
  }

  /* ---------- numbers, arrows and the small map ---------- */
  private numbers(s: R.State, dt: number) {
    const { me } = this.o, c = s.trucks[me], left = Math.max(0, Math.ceil(s.plan.seconds - s.t)), set = (q: string, v: string) => { const e = this.$(q); if (e.textContent !== v) e.textContent = v; };
    set(".rr-clock b", String(left)); this.$(".rr-clock").className = `rr-clock${R.goldTime(s) ? " gold" : s.t >= s.plan.trouble ? " wet" : ""}`;
    if ((this.sayT -= dt) <= 0) set(".rr-say", ""); this.popT -= dt;
    if (c) {
      set(".rr-mine b", String(c.scrap)); const ram = this.$(".rr-ram"); ram.style.setProperty("--full", (c.ram > 0 ? c.ram / 0.75 : 1 - c.cool / 4.5).toFixed(3)); ram.toggleAttribute("data-ready", c.cool === 0);
      const p = this.$(".rr-power"); p.hidden = !c.power; if (c.power) { set(".rr-power b", GIFT[c.power]); set(".rr-power span", `${Math.ceil(c.left)} s`); p.dataset.kind = String(c.power); }
    }
    if ((this.mapAt -= dt) <= 0) { this.mapAt = 0.06; this.map(s); }
    if ((this.boardAt -= dt) <= 0) {
      this.boardAt = 0.25; const list = R.ranking(s);
      this.$(".rr-board").replaceChildren(...list.map((t) => { const li = document.createElement("li"), i = document.createElement("i"), n = document.createElement("span"), b = document.createElement("b"); i.style.background = PAINTS[this.o.paints[t.id] % 8]; n.textContent = this.o.names[t.id]; b.textContent = String(t.scrap); li.append(i, n, b); if (t.id === me) li.className = "me"; return li; }));
    }
    const m = s.marks[0], lead = s.trucks[s.leader], drop = this.$(".rr-drop"), head = this.$(".rr-lead");
    const a = this.point(drop, m && m.at - s.t < 5 ? [m.x, m.z] : null), b = this.point(head, lead && lead.id !== me ? [this.poses[lead.id].x, this.poses[lead.id].z] : null, lead && PAINTS[this.o.paints[lead.id] % 8]);
    if (a && b && a[0] === b[0] && Math.abs(a[1] - b[1]) < 46) head.style.transform = `translate(${b[0]}px, ${a[1] + (a[1] + 46 > this.high - 120 ? -46 : 46)}px)`;
  }
  private v = new THREE.Vector3();
  /** A small arrow at the side of the screen, only for what you can't see. */
  private point(el: HTMLElement, at: [number, number] | null, color?: string): [number, number] | null {
    if (!at) { el.style.display = "none"; return null; } const v = this.v.set(at[0], 1, at[1]).project(this.look!.cam), behind = v.z > 1; let x = behind ? -v.x : v.x, y = behind ? -v.y : v.y;
    if (!behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.95) { el.style.display = "none"; return null; }
    x = Math.sign(x) || 1; y = behind ? -0.25 : Math.max(-0.5, Math.min(0.6, y));
    const w = this.wide, h = this.high, map = this.$(".rr-map"), top = x > 0 ? map.offsetTop + map.offsetHeight + 26 : 120, X = w / 2 + x * (w / 2 - 46), Y = Math.max(top, Math.min(h - 150, h / 2 - y * (h / 2 - 60)));
    el.style.display = "block"; el.style.transform = `translate(${X}px, ${Y}px)`; el.style.setProperty("--a", `${behind ? x * 2.6 : x * 1.57}rad`); if (color) el.style.setProperty("--c", color); return [X, Y];
  }
  private map(s: R.State) {
    const e = this.$<HTMLCanvasElement>(".rr-map"), w = e.clientWidth, h = e.clientHeight, k = Math.min(3, devicePixelRatio || 1), g = e.getContext("2d"); if (!w || !g) return;
    if (e.width !== Math.round(w * k)) { e.width = Math.round(w * k); e.height = Math.round(h * k); }
    const u = Math.min(w / (2 * R.HALL.w), h / (2 * R.HALL.l)), D = R.DOCK, { plan } = s, { w: W, l: L } = R.HALL, me = s.trucks[this.o.me];
    // Seen from above, looking along +z: +x is on the left.
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.translate(w / 2, h / 2); g.scale(-u, -u);
    const dot = (x: number, z: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, z, r / u, 0, 7); g.fill(); }, water = R.waterAt(s);
    if (plan.slope && water > 0.03) { const x = Math.max(-W, 7 - (27 * (water - 0.03)) / 0.92); g.fillStyle = "#2f7f96aa"; g.fillRect(x, -L, W - x, 2 * L); }
    for (const [x, z, r] of plan.mud) dot(x, z, r * u, "#7a5230");
    if (plan.hole) { g.fillStyle = plan.slope ? "#2f8ea8" : "#0c0e10"; g.fillRect(D.x0, D.z0, D.x1 - D.x0, D.z1 - D.z0); }
    g.fillStyle = "#8b949a"; for (const [x, z] of plan.columns) g.fillRect(x - 0.9, z - 0.9, 1.8, 1.8);
    for (const m of s.marks) if (m.at - s.t < 5) { g.strokeStyle = "#ffcf5a"; g.lineWidth = 1.6 / u; g.beginPath(); g.arc(m.x, m.z, 3.6, 0, 7); g.stroke(); }
    for (const b of s.bits) if (b.wait <= 0) dot(b.x, b.z, b.gift ? 3 : 1.3, b.gift === 1 ? "#ff5a48" : b.gift ? "#7cc7ff" : "#ff9d4d");
    for (const c of s.trucks) { if (c === me || c.down > 0) continue; const p = this.poses[c.id]; if (c.id === s.leader) dot(p.x, p.z, 5.2, "#ffe14d"); dot(p.x, p.z, 3.5, PAINTS[this.o.paints[c.id] % 8]); }
    if (me && me.down <= 0) { const p = this.poses[me.id]; if (s.leader === me.id) dot(p.x, p.z, 7, "#ffe14d"); g.save(); g.translate(p.x, p.z); g.rotate(-p.h); g.scale(1 / u, 1 / u); g.beginPath(); g.moveTo(0, 7); g.lineTo(-4.6, -4.6); g.lineTo(0, -2.2); g.lineTo(4.6, -4.6); g.closePath(); g.fillStyle = PAINTS[this.o.paints[me.id] % 8]; g.strokeStyle = "#fff"; g.lineWidth = 1.6; g.fill(); g.stroke(); g.restore(); }
  }
  get state() { return this.s; }
  dispose() { this.gone = true; this.letGo(); for (const f of this.off.splice(0)) f(); this.noise.close(); this.look?.dispose(); this.look = null; this.root.classList.remove("rumble"); this.root.replaceChildren(); }
}
