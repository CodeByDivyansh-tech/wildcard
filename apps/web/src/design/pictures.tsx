import { useEffect, useState } from "react";

const here = new Set<string>();
/** True once a picture from /boards has arrived. Until then (or if it can't) a game draws a plain board itself. */
export function usePicture(name: string): boolean {
  const [ok, setOk] = useState(() => here.has(name));
  useEffect(() => {
    if (here.has(name)) return setOk(true);
    let off = false;
    const im = new Image();
    im.onload = () => {
      here.add(name);
      if (!off) setOk(true);
    };
    im.src = `/boards/${name}.webp`;
    return () => {
      off = true;
    };
  }, [name]);
  return ok;
}

/** Pawn pictures: 0–3 are the four seat colours, 4–11 the eight player colours. `foot` is how far down it stands. */
const PAWN = { w: 168, h: 232, foot: 0.6858 };
export const seatPawn = (seat: number) => seat;
export const playerPawn = (color: number) => 3 + Math.min(8, Math.max(1, color));

/**
 * A turned wooden pawn for use inside an SVG, `size` units wide, standing on
 * (0, 0). `plain` is the colour of the counter shown until the picture is here.
 */
export function Pawn({ index, size, plain }: { index: number; size: number; plain: string }) {
  const ready = usePicture(`pawn-${index}`);
  if (!ready)
    return (
      <g>
        <circle r={size * 0.35} fill={plain} stroke="rgba(0,0,0,.5)" strokeWidth={size * 0.05} />
        <circle r={size * 0.16} cx={-size * 0.06} cy={-size * 0.08} fill="#fff" opacity="0.4" />
      </g>
    );
  const h = (size * PAWN.h) / PAWN.w;
  // The spot it stands on lies a little below the middle of the square, so that the whole pawn looks centred.
  const down = size * 0.17;
  return (
    <g>
      <ellipse cx={size * 0.11} cy={down + size * 0.06} rx={size * 0.42} ry={size * 0.26} fill="#1c0f06" opacity="0.16" />
      <ellipse cx={size * 0.06} cy={down + size * 0.03} rx={size * 0.385} ry={size * 0.285} fill="#1c0f06" opacity="0.34" />
      <image href={`/boards/pawn-${index}.webp`} x={-size / 2} y={down - h * PAWN.foot} width={size} height={h} />
    </g>
  );
}
