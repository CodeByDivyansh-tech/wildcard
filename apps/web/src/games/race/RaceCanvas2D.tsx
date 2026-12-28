import { memo, useEffect, useRef } from "react";
import { Race } from "@toli/shared";
import { Pacer } from "../../lib/pacer";
import { perf } from "../../lib/perf";
import { PLAYER_HEX } from "../../three/colors";
import { prefersReducedMotion } from "../../three/support";
import { LOOKS } from "./looks";
import type { RacerLook } from "./RaceCanvas3D";
import type { RaceStore } from "./raceStore";

/**
 * The same race drawn top-down in 2D, for phones without WebGL and for
 * low-data mode. Same server, same physics, same controls; only the drawing
 * differs. The view turns with your car so "up" is always ahead.
 */
export default memo(function RaceCanvas2D({ store, racers, follow, trackId }: { store: RaceStore; racers: RacerLook[]; follow: string | null; trackId: Race.TrackId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    const look = LOOKS[Race.placeOf(trackId)];
    let raf = 0;
    const calm = prefersReducedMotion();
    const pacer = new Pacer(matchMedia("(pointer: coarse)").matches);
    let last: number | null = null;
    perf.reset();
    perf.look = "simple view";
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (!pacer.tick(t)) return;
      if (last !== null && t - last < 300) perf.log.add(t - last);
      last = t;
      perf.target = pacer.target;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = c.clientWidth, h = c.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = look.ground;
      g.fillRect(0, 0, w, h);
      const id = follow ?? store.latest()?.order[0] ?? null;
      const me = id ? store.pose(id) : null;
      const scale = Math.min(w, h) / 70;
      g.save();
      g.translate(w / 2, h * 0.62);
      g.scale(scale, scale);
      if (me) {
        g.rotate(me.h - Math.PI); // heading up the screen
        g.translate(-me.x, -me.z);
      }
      const { pts, halfWidth } = store.track;
      const path = () => {
        g.beginPath();
        pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
        g.closePath();
      };
      g.lineJoin = "round";
      path();
      g.strokeStyle = "#f5f2e9";
      g.lineWidth = halfWidth * 2 + 2.4;
      g.stroke();
      path();
      g.strokeStyle = look.road;
      g.lineWidth = halfWidth * 2;
      g.stroke();
      path();
      g.setLineDash([2, 2]);
      g.strokeStyle = "rgba(245,242,233,0.5)";
      g.lineWidth = 0.3;
      g.stroke();
      g.setLineDash([]);
      // Start line
      const s = pts[store.track.start], st = store.track.tan[store.track.start];
      g.save();
      g.translate(s.x, s.z);
      g.rotate(Math.atan2(st.z, st.x) + Math.PI / 2);
      g.fillStyle = "#f5f2e9";
      g.fillRect(-halfWidth, -0.8, halfWidth * 2, 1.6);
      g.restore();
      // Boost pads
      for (const pad of store.track.pads) {
        const p = pts[pad.idx], t = store.track.tan[pad.idx];
        g.save();
        g.translate(p.x - t.z * pad.side, p.z + t.x * pad.side);
        g.rotate(Math.atan2(t.z, t.x));
        g.fillStyle = "#ffb52b";
        for (const k of [-2, 0, 2]) {
          g.beginPath();
          g.moveTo(k - 0.8, -2.4);
          g.lineTo(k + 0.9, 0);
          g.lineTo(k - 0.8, 2.4);
          g.fill();
        }
        g.restore();
      }
      for (const r of racers) {
        const p = store.pose(r.id);
        if (!p) continue;
        g.save();
        if (r.ghost) g.globalAlpha = me ? 0.45 * Math.min(1, Math.hypot(p.x - me.x, p.z - me.z) / 4) : 0.45;
        g.translate(p.x, p.z);
        // In a slipstream: the air streaming past.
        if (r.id === id && p.tow > 0.2 && !calm) {
          g.save();
          g.rotate(-p.h);
          g.fillStyle = `rgba(255,255,255,${(0.35 * Math.min(1, p.tow)).toFixed(2)})`;
          for (const [x, k] of [[-1.7, 0], [1.7, 0.4], [-2.2, 0.7], [2.3, 0.2]]) g.fillRect(x, 5 - (((performance.now() / 260 + k) % 1) * 11), 0.12, 2.4);
          g.restore();
        }
        g.rotate(-p.h - Math.sign(p.charge) * Math.min(0.4, 0.15 + Math.abs(p.charge) * 0.2));
        if (p.boost > 0) {
          g.fillStyle = "#ffb52b";
          g.beginPath();
          g.moveTo(-0.8, -1.4);
          g.lineTo(0, -3.4 - Math.random());
          g.lineTo(0.8, -1.4);
          g.fill();
        }
        g.fillStyle = "#171a1f";
        g.fillRect(-1.1, -1.6, 2.2, 3.2);
        g.fillStyle = r.ghost ? "#dfeaf5" : PLAYER_HEX[r.color] ?? "#ff765e";
        g.fillRect(-0.9, -1.4, 1.8, 2.8);
        g.fillStyle = "#171a1f";
        g.fillRect(-0.6, -0.3, 1.2, 0.9);
        g.restore();
      }
      // Where cars have just touched.
      const now = performance.now();
      for (const h of store.hits) {
        if (!seen.has(h.no)) seen.set(h.no, now);
        const age = (now - seen.get(h.no)!) / 260, a = store.pose(h.a), b = store.pose(h.b);
        if (age > 1 || !a || !b) continue;
        g.strokeStyle = `rgba(255,214,140,${(1 - age).toFixed(2)})`;
        g.lineWidth = 0.3;
        g.beginPath();
        for (let i = 0; i < 7; i++) {
          const w = (i / 7) * Math.PI * 2 + h.no, r = 0.8 + age * (1.2 + h.v * 0.12);
          g.moveTo((a.x + b.x) / 2 + Math.cos(w) * r, (a.z + b.z) / 2 + Math.sin(w) * r);
          g.lineTo((a.x + b.x) / 2 + Math.cos(w) * (r + 0.9), (a.z + b.z) / 2 + Math.sin(w) * (r + 0.9));
        }
        g.stroke();
      }
      g.restore();
    };
    const seen = new Map<number, number>(store.hits.map((h) => [h.no, -1e9]));
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [store, racers, follow, trackId]);
  return <canvas ref={ref} className="block h-full w-full" aria-label="Race track, top-down view" />;
});
