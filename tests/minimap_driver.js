// Test helper, run inside a page: drives a time trial by watching the car's
// dot on the little map, the way a person watches the road. No network and no
// app code: it only looks at the page and presses keys.
(() => {
  const held = {}, said = {};
  const press = (code, on) => {
    // A key that is held down repeats, as on a real keyboard.
    const now = performance.now(), again = on && held[code] && now - (said[code] ?? 0) > 400;
    if (!!held[code] === on && !again) return;
    held[code] = on;
    said[code] = now;
    window.dispatchEvent(new KeyboardEvent(on ? "keydown" : "keyup", { code, bubbles: true }));
  };
  const seen = [];
  let idx = null, track = null;
  const look = () => {
    requestAnimationFrame(look);
    const view = document.querySelector("[data-testid=race-view]"), dot = view?.querySelector("[data-testid=mini-map] circle[data-me]");
    const T = view && window.__track[view.dataset.track];
    if (!dot || !T || !dot.getAttribute("cx") || document.querySelector("[data-testid=trial-finish]")) {
      seen.length = 0;
      idx = null;
      for (const k of Object.keys(held)) press(k, false);
      return;
    }
    const now = performance.now(), x = +dot.getAttribute("cx"), z = +dot.getAttribute("cy"), N = T.pts.length;
    seen.push([now, x, z]);
    while (seen.length > 2 && now - seen[0][0] > 160) seen.shift();
    let near = 0, best = 1e9;
    T.pts.forEach((p, i) => {
      if (idx !== null && Math.min((i - idx + N) % N, (idx - i + N) % N) > 14) return;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) [best, near] = [d, i];
    });
    idx = near;
    const [t0, x0, z0] = seen[0], dt = (now - t0) / 1000, dx = x - x0, dz = z - z0, dist = Math.hypot(dx, dz), v = dt > 0.02 ? dist / dt : 0;
    const h = dist > 0.6 ? Math.atan2(dx, dz) : Math.atan2(T.tan[idx].x, T.tan[idx].z);
    const at = (idx + Math.round(6 + v * 0.26)) % N, to = { ...T.pts[at] };
    // Something stands on the road ahead: aim for the wider side of it.
    const o = (T.hazards ?? []).find((q) => { const gap = (q.idx - idx + N) % N; return gap < 22 || gap > N - 3; });
    if (o) {
      const left = T.half[o.idx] + o.side - o.r, right = T.half[o.idx] - o.side - o.r, side = right > left ? o.side + o.r + right / 2 : o.side - o.r - left / 2;
      to.x -= T.tan[at].z * side;
      to.z += T.tan[at].x * side;
    }
    let d = Math.atan2(to.x - x, to.z - z) - h;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const a = T.tan[(idx + 5) % N], b = T.tan[(idx + 18) % N], bend = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.z * b.z)));
    const safe = T.maxSpeed * (window.__pace ?? 0.72) * (1 - Math.min(0.6, bend));
    press("ArrowRight", d < -0.1);
    press("ArrowLeft", d > 0.1);
    press("ArrowUp", !window.__noGas && !window.__brake && v < safe);
    press("ArrowDown", !!window.__brake || v > safe + 6);
    window.__v = v;
    window.__top = Math.max(window.__top ?? 0, v);
  };
  requestAnimationFrame(look);
})();
