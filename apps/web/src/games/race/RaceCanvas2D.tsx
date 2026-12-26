import { useEffect, useRef } from "react";
import { Race } from "@toli/shared";
import { PLAYER_HEX } from "../../three/colors";
import type { RacerLook } from "./RaceCanvas3D";
import type { RaceStore } from "./raceStore";

/**
 * The same race drawn top-down in 2D, for phones without WebGL and for
 * low-data mode. Same server, same physics, same controls; only the drawing
 * differs. The view turns with your car so "up" is always ahead.
 */
export default function RaceCanvas2D({ store, racers, follow }: { store: RaceStore; racers: RacerLook[]; follow: string | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      store.settle(dt);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = c.clientWidth, h = c.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = "#4f7a4a";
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
      const { pts, halfWidth } = Race.TRACK;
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
      g.strokeStyle = "#3a3f48";
      g.lineWidth = halfWidth * 2;
      g.stroke();
      path();
      g.setLineDash([2, 2]);
      g.strokeStyle = "rgba(245,242,233,0.5)";
      g.lineWidth = 0.3;
      g.stroke();
      g.setLineDash([]);
      // Start line
      const s = pts[Race.TRACK.start], st = Race.TRACK.tan[Race.TRACK.start];
      g.save();
      g.translate(s.x, s.z);
      g.rotate(Math.atan2(st.z, st.x) + Math.PI / 2);
      g.fillStyle = "#f5f2e9";
      g.fillRect(-halfWidth, -0.8, halfWidth * 2, 1.6);
      g.restore();
      for (const r of racers) {
        const p = store.pose(r.id);
        if (!p) continue;
        g.save();
        g.translate(p.x, p.z);
        g.rotate(-p.h);
        g.fillStyle = "#171a1f";
        g.fillRect(-1.1, -1.6, 2.2, 3.2);
        g.fillStyle = PLAYER_HEX[r.color] ?? "#ff765e";
        g.fillRect(-0.9, -1.4, 1.8, 2.8);
        g.fillStyle = "#171a1f";
        g.fillRect(-0.6, -0.3, 1.2, 0.9);
        g.restore();
      }
      g.restore();
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [store, racers, follow]);
  return <canvas ref={ref} className="block h-full w-full" aria-label="Race track, top-down view" />;
}
