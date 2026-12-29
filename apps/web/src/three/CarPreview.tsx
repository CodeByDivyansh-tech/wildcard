import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { CarModel } from "@toli/shared";
import { makeCar, sculpt, Wheels, type CarOptions } from "../games/race/scene/cars";
import { drawsInSoftware } from "../games/race/scene/quality";
import { loadKit } from "../games/race/scene/sculpted";
import { sky } from "../games/race/scene/surfaces";
import { prefersReducedMotion } from "./support";

/** The chosen car, exactly as it will look in the race, on a slowly turning stand. Drag it to look around it. */
export default function CarPreview({ model, color }: { model: CarModel; color: number }) {
  const host = useRef<HTMLDivElement>(null);
  const pick = useRef<(model: CarModel, color: number) => void>(() => {});

  useEffect(() => {
    const el = host.current!;
    let gl: THREE.WebGLRenderer;
    try {
      gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      return; // the names and colours beside it still work
    }
    gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    gl.debug.checkShaderErrors = false;
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = 0.95;
    gl.domElement.style.cssText = "display:block;width:100%;height:100%";
    el.append(gl.domElement);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    // Soft daylight for the paint and glass to reflect.
    const sunAt = new THREE.Vector3(5, 8, 4).normalize();
    const day = sky({ top: "#5f7f9f", middle: "#c9d6dc", low: "#f4efe4", sun: "#ffffff", cloud: "#ffffff", under: "#c8ced4", cover: 0.45, ground: "#4a4c50" }, sunAt, 256);
    const simple = drawsInSoftware() ? day : null;
    let env: THREE.WebGLRenderTarget | null = null;
    if (simple) scene.add(new THREE.HemisphereLight("#f3efe6", "#4a4c50", 1.6));
    else {
      const pm = new THREE.PMREMGenerator(gl);
      env = pm.fromEquirectangular(day);
      pm.dispose();
      scene.environment = env.texture;
      scene.environmentIntensity = 0.9;
    }
    const sun = new THREE.DirectionalLight("#fff4e0", 2.6);
    sun.position.copy(sunAt).multiplyScalar(12);
    scene.add(sun);
    const turn = new THREE.Group();
    turn.rotation.y = 0.75;
    scene.add(turn);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.6, 0.1, 48).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: "#33383f", roughness: 0.55 }));
    const edge = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.025, 6, 64).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#12a89c", roughness: 0.4 }));
    turn.add(stand, edge);
    const wheels = new Wheels(turn, 4, false, simple), still = new THREE.Matrix4();
    let car: ReturnType<typeof makeCar> | null = null, dirty = true, gone = false;
    const drop = () => {
      if (!car) return;
      turn.remove(car.group);
      car.group.traverse((x) => {
        const m = (x as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        (x as THREE.Mesh).geometry?.dispose();
        m?.map?.dispose();
        m?.normalMap?.dispose();
        m?.dispose();
      });
    };
    pick.current = (nextModel, nextColor) => {
      drop();
      const looks: CarOptions = { model: nextModel, color: nextColor, number: 7, night: false, lacquer: !simple, shadows: false, mirror: simple };
      const mine = (car = makeCar(looks)), here = () => !gone && car === mine;
      mine.group.visible = false;
      turn.add(mine.group);
      const show = () => {
        if (!here()) return;
        mine.group.visible = true;
        mine.wheels.forEach((w, i) => wheels.set(i, still, w, i < 2 ? 0.25 : 0, 0.3));
        wheels.done();
        el.dataset.ready = nextModel;
        dirty = true;
      };
      loadKit(!simple)
        .then(async (kit) => {
          await sculpt(mine, { ...looks, fine: !simple }, kit, here);
          if (here()) wheels.fit(kit, [nextModel]);
        })
        .catch(() => {}) // the plain car will do
        .then(show);
    };
    const size = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      gl.setSize(w, h, false);
      cam.aspect = w / h;
      // Keep the whole stand in view, however narrow the box is.
      const away = Math.max(9.4, 9.4 * (1.32 / cam.aspect));
      cam.position.set(0, 0.34, 0.94).multiplyScalar(away);
      cam.lookAt(0, 0.55, 0);
      cam.updateProjectionMatrix();
      dirty = true;
    };
    size();
    const watch = new ResizeObserver(size);
    watch.observe(el);
    const calm = prefersReducedMotion();
    let raf = 0, last = 0, held: number | null = null, from = 0, letGo = -1e9;
    const down = (e: PointerEvent) => {
      held = e.pointerId;
      from = e.clientX;
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== held) return;
      turn.rotation.y += (e.clientX - from) * 0.012;
      from = e.clientX;
      dirty = true;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== held) return;
      held = null;
      letGo = performance.now();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 30) return; // half speed is plenty for a slow turn, and kinder to the battery
      if (document.visibilityState === "hidden" || (calm && !dirty)) return void (last = now);
      if (!calm && held === null && now - letGo > 1500) turn.rotation.y += Math.min(0.05, (now - (last || now)) / 1000) * 0.5;
      last = now;
      dirty = false;
      gl.render(scene, cam);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      watch.disconnect();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      drop();
      day.dispose();
      env?.dispose();
      gl.dispose();
      gl.forceContextLoss();
      gl.domElement.remove();
    };
  }, []);

  useEffect(() => pick.current(model, color), [model, color]);

  return <div ref={host} className="h-full w-full cursor-grab touch-pan-y active:cursor-grabbing" role="img" aria-label={`Your car: ${model}. Drag to turn it.`} data-testid="car-preview" />;
}
