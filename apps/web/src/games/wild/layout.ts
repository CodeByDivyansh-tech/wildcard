export const CARD_RATIO = 1.46;
export interface HandSpot { x: number; y: number }
export interface HandPlan { width: number; height: number; spots: HandSpot[] }

/**
 * Where every card of a hand lies. Cards overlap, but the strip that shows is
 * always wide enough for a finger; when a row is full the hand gets another
 * row, and only then do the cards get smaller.
 */
export function planHand(n: number, width: number, maxHeight: number, biggest: number, strip = 34): HandPlan {
  const lift = 14; // room for a card that is raised
  for (let w = biggest; ; w -= 2) {
    const h = w * CARD_RATIO, need = Math.max(strip, w * 0.4);
    const perRow = Math.max(1, Math.floor((width - w) / need) + 1), rows = Math.max(1, Math.ceil(n / perRow)), rowStep = h * 0.42;
    const height = h + (rows - 1) * rowStep + lift;
    if ((height > maxHeight || rows > 3) && w > 42) continue;
    const spots: HandSpot[] = [];
    // Even rows, the fuller ones in front.
    const base = Math.floor(n / rows), extra = n % rows;
    for (let r = 0; r < rows; r++) {
      const k = base + (r >= rows - extra ? 1 : 0), step = k > 1 ? Math.min(w * 0.9, (width - w) / (k - 1)) : 0, x0 = (width - (w + step * (k - 1))) / 2;
      for (let i = 0; i < k; i++) spots.push({ x: x0 + i * step, y: lift + r * rowStep });
    }
    return { width: w, height, spots };
  }
}
