import { useEffect, useRef, type RefObject } from "react";
import { cn } from "../lib/cn";
import { useSettings } from "../lib/settings";
import { prefersReducedMotion, useOnScreen, usePageVisible } from "../three/support";

const QUAD = "attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }";

/**
 * A moving background. Purely decoration: it sits behind everything, can't be
 * clicked, and the page is complete without it.
 *
 * Kept light on purpose: it draws nothing while off screen or in a hidden tab,
 * draws at a lower resolution, lowers it again if the device struggles, and
 * finally stands still. Reduced motion and low-data mode get one still frame.
 */
export function ShaderCanvas({ code, sharp = 1, still = 9, tapArea, className }: {
  code: string;
  /** Resolution, as a share of the screen's own pixels. Soft effects can be much lower. */
  sharp?: number;
  /** The moment shown when it doesn't move, in seconds. */
  still?: number;
  /** Presses inside this element send out a ring. */
  tapArea?: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { lowData } = useSettings();
  const calm = lowData || prefersReducedMotion();
  const on = useOnScreen(ref, "0px");
  const seen = usePageVisible();
  const run = useRef<(go: boolean) => void>(() => undefined);

  useEffect(() => {
    const el = ref.current!;
    const gl = el.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) return;
    const part = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, part(gl.VERTEX_SHADER, QUAD));
    gl.attachShader(prog, part(gl.FRAGMENT_SHADER, code));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(prog, "R"), uT = gl.getUniformLocation(prog, "T"), uP = gl.getUniformLocation(prog, "P");

    let scale = Math.min(devicePixelRatio || 1, 1.5) * sharp, time = still, raf = 0, last = 0, going = false, frozen = calm;
    const taps = new Float32Array(12);
    let nextTap = 0;
    const slow: number[] = [];
    const draw = () => {
      gl.uniform2f(uR, el.width, el.height);
      gl.uniform1f(uT, time);
      gl.uniform3fv(uP, taps);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const size = () => {
      const w = Math.max(1, Math.round(el.clientWidth * scale)), h = Math.max(1, Math.round(el.clientHeight * scale));
      if (w === el.width && h === el.height) return;
      el.width = w;
      el.height = h;
      gl.viewport(0, 0, w, h);
      draw();
    };
    const frame = (now: number) => {
      raf = 0;
      const gap = last ? now - last : 16;
      last = now;
      time += Math.min(gap, 60) / 1000;
      draw();
      // Too slow? Halve the resolution, then stand still.
      slow.push(gap);
      if (slow.length === 45) {
        const mid = slow.sort((x, y) => x - y)[22];
        slow.length = 0;
        if (mid > 34) {
          if (scale > 0.45 * sharp) {
            scale = Math.max(0.4 * sharp, scale * 0.55);
            size();
          } else {
            frozen = true;
            el.dataset.moving = "0";
          }
        }
      }
      if (going && !frozen) raf = requestAnimationFrame(frame);
    };
    run.current = (go) => {
      going = go;
      last = 0;
      slow.length = 0;
      el.dataset.moving = go && !frozen ? "1" : "0";
      if (go && !frozen && !raf) raf = requestAnimationFrame(frame);
      if (!go) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();
    draw();
    el.dataset.ready = "1";

    const area = tapArea?.current;
    const press = (e: PointerEvent) => {
      if (frozen) return;
      const r = el.getBoundingClientRect(), i = nextTap++ % 4;
      taps.set([((e.clientX - r.left) / r.width) * el.width, (1 - (e.clientY - r.top) / r.height) * el.height, time], i * 3);
    };
    area?.addEventListener("pointerdown", press);
    return () => {
      run.current = () => undefined;
      cancelAnimationFrame(raf);
      ro.disconnect();
      area?.removeEventListener("pointerdown", press);
    };
  }, [code, sharp, still, calm, tapArea]);

  useEffect(() => run.current(on && seen), [on, seen, calm, code]);

  // A few pixels larger than its section: Chrome gives a canvas exactly as big as the screen a layer of its own, which blacks out the header above it.
  return <canvas ref={ref} aria-hidden data-shader className={cn("pointer-events-none absolute -inset-1 h-[calc(100%+8px)] w-[calc(100%+8px)]", className)} />;
}
