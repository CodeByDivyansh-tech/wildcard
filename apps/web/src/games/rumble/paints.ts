/** The eight truck paints. Rust and dirt come on top. */
export const PAINTS = ["#c94a26", "#2f6fa6", "#557f3f", "#a5436f", "#dba620", "#7650b0", "#1f9c94", "#d9d2c0"];

/** Everyone gets the paint of their own colour; when two friends share one, the second gets the next free paint. */
export function paintsFor(colors: number[]): number[] {
  const free = new Set(PAINTS.map((_, i) => i));
  return colors.map((c) => { const want = (((c - 1) % 8) + 8) % 8, got = free.has(want) ? want : [...free][0]; free.delete(got); return got; });
}
