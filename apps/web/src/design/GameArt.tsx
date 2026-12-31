import type { GameId } from "../data/games";
import type { ReactElement } from "react";

/**
 * Original, hand-built SVG illustrations for each game card.
 * Flat shapes in player colours on a muted category tint: under 1 KB each,
 * no image downloads, sharp on any screen.
 */
const INK = "var(--ink)";
const PAPER = "var(--surface)";

function Ludo() {
  return (
    <g>
      <rect x="45" y="10" width="70" height="70" rx="8" fill={PAPER} stroke={INK} strokeWidth="2" />
      <rect x="45" y="10" width="28" height="28" rx="6" fill="var(--seat0)" />
      <rect x="87" y="10" width="28" height="28" rx="6" fill="var(--seat1)" />
      <rect x="45" y="52" width="28" height="28" rx="6" fill="var(--seat3)" />
      <rect x="87" y="52" width="28" height="28" rx="6" fill="var(--seat2)" />
      <path d="M73 38h14v14H73z" fill={PAPER} stroke={INK} strokeWidth="1.5" />
      <path d="M73 38l7 7 7-7M73 52l7-7 7 7" stroke={INK} strokeWidth="1.5" fill="none" />
      {[[59, 24, "--p1"], [101, 24, "--p2"], [59, 66, "--p3"], [101, 66, "--p4"]].map(([x, y, c]) => (
        <circle key={String(c)} cx={x as number} cy={y as number} r="7" fill={PAPER} stroke={INK} strokeWidth="2" />
      ))}
      <g transform="translate(118 62) rotate(-14)">
        <rect width="24" height="24" rx="6" fill={PAPER} stroke={INK} strokeWidth="2" />
        <circle cx="7" cy="7" r="2.2" fill={INK} />
        <circle cx="17" cy="17" r="2.2" fill={INK} />
        <circle cx="12" cy="12" r="2.2" fill={INK} />
      </g>
    </g>
  );
}

function Snakes() {
  const cells = [];
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 6; c++)
      cells.push(<rect key={`${r}-${c}`} x={38 + c * 14} y={12 + r * 17} width="14" height="17" fill={(r + c) % 2 ? "var(--surface-2)" : PAPER} />);
  return (
    <g>
      <rect x="38" y="12" width="84" height="68" rx="6" fill={PAPER} />
      {cells}
      <rect x="38" y="12" width="84" height="68" rx="6" fill="none" stroke={INK} strokeWidth="2" />
      <g stroke={INK} strokeWidth="2.2" strokeLinecap="round">
        <path d="M52 74L74 22M62 76L84 24" />
        <path d="M58 61l10 3M62 51l10 3M66 41l10 3M70 31l10 3" />
      </g>
      <path d="M110 20c-14 4 4 14-8 20s-12 12-2 18 0 16-10 16" stroke="var(--p2)" strokeWidth="7" strokeLinecap="round" fill="none" />
      <circle cx="110" cy="20" r="6" fill="var(--p2)" />
      <circle cx="112" cy="18.5" r="1.4" fill={INK} />
    </g>
  );
}

function Four() {
  const holes = [];
  const filled: Record<string, string> = { "5-1": "--p1", "5-2": "--p4", "5-3": "--p1", "4-2": "--p1", "4-3": "--p4", "3-3": "--p1", "5-4": "--p4", "4-4": "--p4", "3-4": "--p1", "2-4": "--p4", "5-5": "--p1" };
  for (let r = 0; r < 6; r++)
    for (let c = 0; c < 7; c++) {
      const f = filled[`${r}-${c}`];
      holes.push(<circle key={`${r}-${c}`} cx={50 + c * 10} cy={22 + r * 10} r="3.8" fill={f ? `var(${f})` : "var(--bg)"} />);
    }
  return (
    <g>
      <rect x="42" y="14" width="76" height="66" rx="8" fill="var(--p3)" />
      {holes}
      <path d="M52 72L82 42" stroke={PAPER} strokeWidth="2" strokeDasharray="3 3" opacity="0.8" />
      <circle cx="80" cy="6" r="4.2" fill="var(--p4)" stroke={INK} strokeWidth="1.5" />
    </g>
  );
}

function Draw() {
  return (
    <g>
      <rect x="34" y="12" width="76" height="62" rx="8" fill={PAPER} stroke={INK} strokeWidth="2" />
      <path d="M48 58l14-16 12 10 10-14 14 20z" fill="none" stroke="var(--p3)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="90" cy="28" r="6" fill="none" stroke="var(--p4)" strokeWidth="3" />
      <g transform="translate(104 46) rotate(40)">
        <rect x="0" y="0" width="9" height="34" rx="2" fill="var(--p8)" stroke={INK} strokeWidth="1.8" />
        <path d="M0 34l4.5 9 4.5-9z" fill={PAPER} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
      </g>
      <g>
        <rect x="112" y="10" width="30" height="22" rx="11" fill={INK} />
        <text x="127" y="26" textAnchor="middle" fontSize="14" fontWeight="800" fill={PAPER} fontFamily="var(--font-display)">?</text>
      </g>
    </g>
  );
}

function Quiz() {
  return (
    <g>
      <rect x="32" y="10" width="96" height="30" rx="8" fill={PAPER} stroke={INK} strokeWidth="2" />
      <rect x="42" y="19" width="50" height="5" rx="2.5" fill={INK} />
      <rect x="42" y="28" width="32" height="5" rx="2.5" fill="var(--ink-3)" />
      <circle cx="113" cy="25" r="9" fill="none" stroke="var(--surface-3)" strokeWidth="4" />
      <path d="M113 16a9 9 0 017.8 13.5" stroke="var(--p1)" strokeWidth="4" fill="none" strokeLinecap="round" />
      {[[32, 46, "--p3"], [82, 46, "--p2"], [32, 64, "--p4"], [82, 64, "--p7"]].map(([x, y, c], i) => (
        <g key={i}>
          <rect x={x as number} y={y as number} width="46" height="14" rx="7" fill={PAPER} stroke={INK} strokeWidth="1.8" />
          <circle cx={(x as number) + 8} cy={(y as number) + 7} r="3.5" fill={`var(${c})`} />
          <rect x={(x as number) + 15} y={(y as number) + 5.5} width="22" height="3" rx="1.5" fill="var(--ink-3)" />
        </g>
      ))}
      <path d="M118 66l4 4 8-9" stroke="var(--p2)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function Imposter() {
  const head = (x: number, c: string) => (
    <g key={x}>
      <circle cx={x} cy="44" r="13" fill={`var(${c})`} />
      <circle cx={x - 4.5} cy="42" r="1.9" fill="#242824" />
      <circle cx={x + 4.5} cy="42" r="1.9" fill="#242824" />
      <path d={`M${x - 4} 49c2.5 2 5.5 2 8 0`} stroke="#242824" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </g>
  );
  return (
    <g>
      {head(42, "--p2")}
      {head(68, "--p5")}
      {head(120, "--p6")}
      <circle cx="94" cy="44" r="13" fill={INK} />
      <path d="M85 40h18v4a4 4 0 01-4 4h-2l-2-2-2 2h-2a4 4 0 01-4-4z" fill="var(--p1)" />
      <text x="94" y="20" textAnchor="middle" fontSize="16" fontWeight="800" fill={INK} fontFamily="var(--font-display)">?</text>
      <rect x="30" y="66" width="102" height="12" rx="6" fill={PAPER} stroke={INK} strokeWidth="1.6" />
      <rect x="38" y="70.5" width="40" height="3" rx="1.5" fill="var(--ink-3)" />
    </g>
  );
}

function Clash() {
  return (
    <g>
      <circle cx="76" cy="46" r="32" fill={PAPER} stroke={INK} strokeWidth="2" />
      <circle cx="76" cy="46" r="22" fill="var(--p2)" />
      <path d="M80 28L66 49h9l-3 15 14-22h-9z" fill={PAPER} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M70 12h12M76 12v2" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <g stroke={INK} strokeWidth="2.2" strokeLinecap="round">
        <path d="M118 30h12M114 42h18M120 54h10" />
        <path d="M22 34h10M18 46h16M24 58h8" />
      </g>
    </g>
  );
}

function RaceArt() {
  return (
    <g>
      <path d="M10 70c20-34 48-46 80-44s50 14 62 30" stroke="var(--surface-3)" strokeWidth="20" fill="none" strokeLinecap="round" />
      <path d="M10 70c20-34 48-46 80-44s50 14 62 30" stroke={PAPER} strokeWidth="1.6" strokeDasharray="5 6" fill="none" />
      <g transform="translate(58 44) rotate(-12)">
        <rect x="0" y="0" width="38" height="16" rx="6" fill="var(--accent)" stroke={INK} strokeWidth="2" />
        <rect x="11" y="-7" width="16" height="9" rx="3" fill={INK} />
        <circle cx="8" cy="17" r="4.5" fill={INK} />
        <circle cx="30" cy="17" r="4.5" fill={INK} />
      </g>
      <g transform="translate(100 34) rotate(8)">
        <rect x="0" y="0" width="30" height="13" rx="5" fill="var(--marigold)" stroke={INK} strokeWidth="2" />
        <circle cx="7" cy="14" r="3.6" fill={INK} />
        <circle cx="23" cy="14" r="3.6" fill={INK} />
      </g>
      <g>
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={128 + (i % 2) * 5} y={50 + i * 5} width="5" height="5" fill={i % 2 ? PAPER : INK} />
        ))}
      </g>
    </g>
  );
}

function CarromArt() {
  // A square board seen from above: four pockets, the centre circle, coins and the striker.
  const coins: Array<[number, number, string]> = [
    [80, 45, "var(--marigold)"],
    [72, 40, "#f5f3ed"], [88, 40, "#3a3226"], [72, 50, "#3a3226"], [88, 50, "#f5f3ed"],
    [80, 36, "#3a3226"], [80, 54, "#f5f3ed"], [64, 45, "#f5f3ed"], [96, 45, "#3a3226"],
  ];
  return (
    <g>
      <rect x="38" y="3" width="84" height="84" rx="9" fill="#a5643a" stroke={INK} strokeWidth="2" />
      <rect x="45" y="10" width="70" height="70" rx="4" fill="#efd9a8" />
      {[[48, 13], [112, 13], [48, 77], [112, 77]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="5.2" fill="#242824" />
      ))}
      <rect x="54" y="19" width="52" height="52" rx="3" fill="none" stroke="#a5643a" strokeWidth="1.3" />
      <circle cx="80" cy="45" r="16" fill="none" stroke="#a5643a" strokeWidth="1.3" />
      {coins.map(([x, y, c], i) => (
        <circle key={i} cx={x} cy={y} r="4.6" fill={c} stroke="#242824" strokeWidth="1.1" />
      ))}
      <circle cx="96" cy="68" r="6.4" fill="#f5f3ed" stroke="#242824" strokeWidth="1.6" />
      <circle cx="96" cy="68" r="3" fill="none" stroke="var(--accent)" strokeWidth="1.4" />
      <path d="M96 61L88 52" stroke="#242824" strokeWidth="1.4" strokeDasharray="2 2.5" />
    </g>
  );
}

function RunnerArt() {
  return (
    <g>
      {[[20, 50, 34], [56, 40, 30], [88, 56, 36], [126, 46, 30]].map(([x, y, w], i) => (
        <rect key={i} x={x} y={y} width={w} height={90 - y} fill={i % 2 ? "#6c8fc6" : "#5b7fb8"} />
      ))}
      {[[70, 32], [82, 28], [94, 30]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4.5" fill="#f3c65d" stroke={INK} strokeWidth="1.5" />
      ))}
      <g transform="translate(112 26)">
        <rect x="-6" y="-2" width="12" height="18" rx="5" fill="#ff786e" stroke={INK} strokeWidth="2" />
        <circle cy="-9" r="6" fill="#f0c9a0" stroke={INK} strokeWidth="2" />
        <path d="M-3 16l-8 9M3 16l8 4" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      </g>
    </g>
  );
}

function FreeCellArt() {
  const card = (x: number, r: number, t: string, red: boolean) => (
    <g transform={`translate(${x} 46) rotate(${r})`}>
      <rect x="-15" y="-21" width="30" height="42" rx="4" fill="#fff" stroke={INK} strokeWidth="2" />
      <text x="0" y="7" textAnchor="middle" fontSize="18" fill={red ? "#d9453c" : "#242824"}>{t}</text>
    </g>
  );
  return (
    <g>
      <rect x="30" y="10" width="100" height="72" rx="10" fill="#2f8f6e" />
      {card(60, -12, "♠", false)}
      {card(80, 0, "♥", true)}
      {card(100, 12, "♦", true)}
    </g>
  );
}

function MemoryArt() {
  return (
    <g>
      {Array.from({ length: 8 }, (_, k) => {
        const x = 34 + (k % 4) * 24, y = 14 + Math.floor(k / 4) * 34;
        const open = k === 1 || k === 6;
        return (
          <g key={k}>
            <rect x={x} y={y} width="20" height="28" rx="4" fill={open ? PAPER : "var(--rani)"} stroke={INK} strokeWidth="1.8" />
            {open && <text x={x + 10} y={y + 19} textAnchor="middle" fontSize="13">🥭</text>}
          </g>
        );
      })}
    </g>
  );
}

function TilesArt() {
  return (
    <g>
      {[[44, 22, "🥭"], [70, 22, "🪁"], [96, 22, "🥭"], [57, 40, "🌶️"], [83, 40, "🥭"]].map(([x, y, t], i) => (
        <g key={i}>
          <rect x={x as number} y={(y as number) + 3} width="26" height="30" rx="5" fill="#c98a4e" />
          <rect x={x as number} y={y as number} width="26" height="30" rx="5" fill="#fdf3df" stroke={INK} strokeWidth="1.8" />
          <text x={(x as number) + 13} y={(y as number) + 21} textAnchor="middle" fontSize="15">{t}</text>
        </g>
      ))}
    </g>
  );
}

function GolfArt() {
  return (
    <g>
      <rect x="30" y="12" width="100" height="70" rx="12" fill="#5cc488" stroke="#2f8f6e" strokeWidth="3" />
      <circle cx="104" cy="34" r="6" fill={INK} />
      <path d="M104 34V14" stroke={INK} strokeWidth="2" />
      <path d="M104 14l14 5-14 5z" fill="#ff786e" />
      <path d="M52 66q20-40 46-30" stroke={PAPER} strokeWidth="2" fill="none" strokeDasharray="4 4" />
      <circle cx="52" cy="68" r="5" fill="#fff" stroke={INK} strokeWidth="1.8" />
    </g>
  );
}

function PoolArt() {
  return (
    <g>
      <rect x="14" y="14" width="132" height="62" rx="12" fill="#5e3621" />
      <rect x="22" y="22" width="116" height="46" rx="5" fill="#2f7a51" />
      {[[100, 45, "#ecba26"], [111, 39, "#cc342e"], [111, 51, "#1a1a1c"], [122, 33, "#204ca0"], [122, 45, "#e87422"], [122, 57, "#1e7648"]].map(([x, y, c], i) => (
        <circle key={i} cx={x as number} cy={y as number} r="5.6" fill={c as string} />
      ))}
      <circle cx="48" cy="45" r="5.6" fill="#f6f3ea" />
      <path d="M41 46L6 58" stroke="#e0c08a" strokeWidth="3.2" strokeLinecap="round" />
    </g>
  );
}

function RumbleArt() {
  return (
    <g>
      <rect x="14" y="66" width="132" height="8" rx="4" fill="#8b8780" />
      {[[26, "#c94a26", 1], [92, "#2f6fa6", -1]].map(([x, c, d]) => (
        <g key={x as number} transform={d === 1 ? `translate(${x} 34)` : `translate(${(x as number) + 44} 34) scale(-1 1)`}>
          <path d="M0 12h20l3-10h11l6 10h4v14H0z" fill={c as string} />
          <path d="M23 11l2-6h7l4 6z" fill="#22262a" />
          <path d="M44 14l5-2v16l-5-2z" fill="#e0a92b" />
          <circle cx="10" cy="27" r="6.5" fill="#22262a" /><circle cx="35" cy="27" r="6.500" fill="#22262a" />
          <path d="M3 11l5-6 6 6z" fill="#8a4a22" />
        </g>
      ))}
      <path d="M80 26l2 9 8-3-5 7 8 4-9 1 1 9-6-7-6 7 1-9-9-1 8-4-5-7 8 3z" fill="#ffb52e" />
    </g>
  );
}

function SkyArt() {
  return (
    <g>
      <path d="M6 74c22-9 38 4 60-3s44-9 88 1v10H6z" fill="#2f9aa0" />
      <path d="M96 76c4-15 14-22 27-23-5 7-5 16 1 23z" fill="#4a5a63" />
      <path d="M90 77h42" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".8" />
      <g transform="rotate(-10 70 38)">
        <path d="M28 38c0-5 12-8 32-8h30c9 0 14 4 14 8s-5 8-14 8H60c-20 0-32-3-32-8z" fill="#e9dfc8" />
        <path d="M60 36l-12-26h12l22 26zM60 40l-12 26h12l22-26z" fill="#c23a24" />
        <path d="M30 38l-8-13h8l11 11zM30 38l-6 8h7l10-7z" fill="#c23a24" />
        <path d="M74 33c4-4 11-4 15 0l-3 4H75z" fill="#22343f" />
        <path d="M105 24c2 9 2 19 0 28" stroke="#ffb52e" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>
    </g>
  );
}

function WildArt() {
  const cards: Array<[number, string, string]> = [[-22, "#12719a", "7"], [0, "#f0ab2e", "2"], [22, "#c4265c", "9"]];
  return (
    <g>
      {cards.map(([r, c, n]) => (
        <g key={c} transform={`rotate(${r} 70 96) translate(51 12)`}>
          <rect width="38" height="55" rx="6" fill="#f7f1e2" />
          <rect x="2.500" y="2.500" width="33" height="50" rx="4" fill={c} />
          <text x="19" y="38" fontSize="30" fontWeight="800" textAnchor="middle" fill={n === "2" ? "#2a1d08" : "#f7f1e2"} fontFamily="var(--font-display)">{n}</text>
        </g>
      ))}
    </g>
  );
}

const ART: Record<GameId, () => ReactElement> = {
  pool: PoolArt,
  runner: RunnerArt,
  freecell: FreeCellArt,
  memory: MemoryArt,
  tiles: TilesArt,
  golf: GolfArt,
  ludo: Ludo,
  race: RaceArt,
  rumble: RumbleArt,
  sky: SkyArt,
  wild: WildArt,
  carrom: CarromArt,
  snakes: Snakes,
  four: Four,
  draw: Draw,
  quiz: Quiz,
  imposter: Imposter,
  clash: Clash,
};

export function GameArt({ id, className }: { id: GameId; className?: string }) {
  const Art = ART[id];
  return (
    <svg viewBox="0 0 160 90" className={className} aria-hidden="true">
      <Art />
    </svg>
  );
}
