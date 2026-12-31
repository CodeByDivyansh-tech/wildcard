import type { CSSProperties, ReactNode } from "react";
import { DECK, type Face } from "@toli/shared/games/wild";
import type { Family } from "../../data/games";
import { Suit, WildMark } from "../../design/Suit";

/**
 * Wild's own cards. The whole card is printed in its suit's colour, because in
 * a full hand only a strip of each one shows. Suit shapes and the corner sign
 * say the same thing for people who don't tell the colours apart.
 */
export const SUIT_FAMILY: Family[] = ["board", "party", "action", "puzzle"];
export const SUIT_NAME = ["Diamond", "Petal", "Wheel", "Leaf"];
/** Ink colours, chosen to stay apart from each other on a dark table. The third is light and carries dark print. */
export const SUIT_INK = [
  { card: "#12719a", deep: "#0c5677", print: "#f7f1e2" },
  { card: "#c4265c", deep: "#981844", print: "#f7f1e2" },
  { card: "#f0ab2e", deep: "#d38d13", print: "#2a1d08" },
  { card: "#5c9436", deep: "#447324", print: "#f7f1e2" },
];
const WILD = { card: "#23262d", deep: "#33373f", print: "#f7f1e2" };

export const FACE_NAME: Record<Face, string> = { 1: "1", 2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9", stop: "Stop", turn: "Turn", two: "Take 2", gift: "Gift", wild: "Wild", three: "Take 3", swirl: "Swirl" };
export const FACE_HELP: Partial<Record<Face, string>> = {
  stop: "The next player misses a turn.",
  turn: "Play goes the other way round.",
  two: "The next player takes 2, or passes it on with another Take card.",
  gift: "Give one of your cards to anyone.",
  wild: "Fits on everything. You name the suit.",
  three: "Fits on everything. You name the suit, and the next player takes 3.",
  swirl: "Everybody passes their whole hand to the next player. You name the suit.",
};
export const cardName = (id: number) => { const c = DECK[id]; return c.suit === null ? FACE_NAME[c.face] : `${SUIT_NAME[c.suit]} ${FACE_NAME[c.face]}`; };

/** The big sign in the middle of a card that isn't a number, on a 60 × 60 field. */
function Sign({ face, print }: { face: Face; print: string }): ReactNode {
  const line = { fill: "none", stroke: print, strokeWidth: 6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  if (face === "stop") return <g fill={print}><path d="M19 4h22l15 15v22L41 56H19L4 41V19z" opacity=".22" /><rect x="19" y="17" width="8" height="26" rx="3" /><rect x="33" y="17" width="8" height="26" rx="3" /></g>;
  if (face === "turn") return <g {...line}><path d="M14 52V26a13 13 0 0 1 26 0v18" /><path d="M29 35l11 11 11-11" /></g>;
  if (face === "gift") return <g><path d="M8 28h44v26H8z" fill={print} opacity=".3" /><path d="M4 18h52v11H4z" fill={print} /><path d="M30 18v36" stroke={print} strokeWidth="6" /><path d="M30 17c-6-14-20-13-17-4 1 4 9 4 17 4 8 0 16 0 17-4 3-9-11-10-17 4z" fill="none" stroke={print} strokeWidth="4.5" strokeLinejoin="round" /></g>;
  if (face === "swirl") return <g {...line} strokeWidth="5.5"><path d="M30 6a24 24 0 0 1 24 24M54 30a24 24 0 0 1-24 24M30 54A24 24 0 0 1 6 30M6 30A24 24 0 0 1 30 6" strokeDasharray="27 11" /><path d="M46 22l8 8 6-9M22 46l-9 7 9 7" strokeWidth="5" /></g>;
  // Take cards: the cards you will be holding.
  const n = face === "two" ? 2 : 3;
  return (
    <g>
      {Array.from({ length: n }, (_, i) => <rect key={i} x="17" y="8" width="27" height="38" rx="5" fill={print} fillOpacity={0.35 + 0.65 * ((i + 1) / n)} stroke={print} strokeWidth="1.5" transform={`rotate(${(i - (n - 1) / 2) * 24} 30 58)`} />)}
    </g>
  );
}

export function WildCardFace({ id, width, className, style }: { id: number; width: number; className?: string; style?: CSSProperties }) {
  const c = DECK[id], ink = c.suit === null ? WILD : SUIT_INK[c.suit], number = /\d/.test(c.face), family = c.suit === null ? null : SUIT_FAMILY[c.suit];
  const corner = number ? c.face : c.face === "two" ? "+2" : c.face === "three" ? "+3" : null;
  return (
    <svg viewBox="0 0 100 146" width={width} height={width * 1.46} className={className} style={{ display: "block", ["--suit-cut" as string]: ink.deep, ...style }} role="img" aria-label={cardName(id)}>
      <rect width="100" height="146" rx="13" fill="#f7f1e2" />
      <rect x="4" y="4" width="92" height="138" rx="10" fill={ink.card} />
      {/* The suit again, large and quiet, running off the corner like a woodblock print. */}
      {family && (
        <svg x="4" y="4" width="92" height="138" viewBox="4 4 92 138" aria-hidden>
          <svg x="28" y="68" width="92" height="92" viewBox="0 0 24 24" style={{ color: ink.deep, ["--suit-cut" as string]: ink.card }}><Suit family={family} size={24} /></svg>
        </svg>
      )}
      <g fill={ink.print} fontFamily="var(--font-display)" fontWeight="800">
        {corner ? <text x={number ? 20 : 21} y="33" fontSize={number ? 31 : 24} textAnchor="middle">{corner}</text> : c.suit === null ? <g><WildMark x={11} y={11} size={22} /></g> : <svg x="10" y="11" width="22" height="22" viewBox="0 0 60 60"><Sign face={c.face} print={ink.print} /></svg>}
        {family && <svg x="12" y="38" width="16" height="16" viewBox="0 0 24 24" style={{ color: ink.print, ["--suit-cut" as string]: ink.card }}><Suit family={family} size={24} /></svg>}
        {number ? (
          <text x="50" y="108" fontSize="88" textAnchor="middle" letterSpacing="-3">{c.face}</text>
        ) : (
          <>
            {c.face === "wild" ? <WildMark x={21} y={42} size={58} /> : <svg x="21" y="44" width="58" height="58" viewBox="0 0 60 60" overflow="visible"><Sign face={c.face} print={ink.print} /></svg>}
            <text x="50" y="130" fontSize="19" textAnchor="middle">{FACE_NAME[c.face]}</text>
          </>
        )}
      </g>
      {/* 6 and 9 look alike in a fan. */}
      {(c.face === "6" || c.face === "9") && <rect x="32" y="117" width="36" height="5" rx="2.5" fill={ink.print} />}
    </svg>
  );
}

/** Every card from behind: the four suits, small, on night blue. */
export function WildCardBack({ width, className, style }: { width: number; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 100 146" width={width} height={width * 1.46} className={className} style={{ display: "block", ...style }} aria-hidden>
      <rect width="100" height="146" rx="13" fill="#f7f1e2" />
      <rect x="4" y="4" width="92" height="138" rx="10" fill="#20242c" />
      <rect x="10" y="10" width="80" height="126" rx="6" fill="none" stroke="#f7f1e2" strokeOpacity=".22" strokeWidth="1.5" />
      <WildMark x={25} y={48} size={50} />
    </svg>
  );
}
