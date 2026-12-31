import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Four } from "@toli/shared";
import { dailySeed } from "@toli/shared/games/rng";
import { Button } from "../design/Button";
import { PlaySettings } from "../design/RaceGraphics";
import { Spinner } from "../design/primitives";
import { gameById, type GameId } from "../data/games";
import { FreeCellGame } from "../games/arcade/FreeCellGame";
import { GolfGame } from "../games/arcade/GolfGame";
import { MemoryGame } from "../games/arcade/MemoryGame";
import { RunnerGame } from "../games/arcade/RunnerGame";
import { TilesGame } from "../games/arcade/TilesGame";
import { PoolPractice } from "../games/pool/PoolPractice";
import type { ArcadeProps } from "../games/arcade/types";
import { FourBoard, FOUR_RATIO } from "../games/fourInARow/FourBoard";
import { markPlayed, todayLocal } from "../lib/arcadeStore";
import { navigate } from "../lib/router";
import { reportSoloPlay } from "../lib/playStats";
import { sfx } from "../lib/sound";
import type { FourMatch, Player } from "../room/types";
import { HowToSheet } from "../design/HowTo";
import { FitBox, GameFrame, GameHeader } from "../design/GameShell";

const SkySolo = lazy(() => import("../games/sky/SkySolo"));
const TimeTrial = lazy(() => import("../games/race/TimeTrial"));

const freshSeed = () => Math.floor(Math.random() * 2 ** 31);

export const ARCADE: Partial<Record<GameId, (p: ArcadeProps) => React.ReactElement>> = {
  runner: RunnerGame,
  freecell: FreeCellGame,
  memory: MemoryGame,
  tiles: TilesGame,
  golf: GolfGame,
  pool: PoolPractice,
  race: () => <TimeTrial />,
  sky: () => <SkySolo />,
};

/**
 * Solo, daily and one-device games: they run in this browser, need no room
 * and no server, and keep your best on this device.
 */
export function ArcadePlay({ id, daily, local }: { id: GameId; daily: boolean; local: boolean }) {
  const g = gameById(id);
  const [help, setHelp] = useState(false);
  const [seed] = useState(() => (daily ? dailySeed(todayLocal(), 7) % 2 ** 31 : freshSeed()));
  // A game that moves by itself waits while somebody reads; its own pause card can open the guide too.
  const openHelp = useCallback(() => {
    window.dispatchEvent(new Event("wildcard:pause"));
    setHelp(true);
  }, []);
  const closeHelp = useCallback(() => {
    setHelp(false);
    window.dispatchEvent(new Event("wildcard:resume"));
  }, []);
  useEffect(() => {
    window.addEventListener("wildcard:help", openHelp);
    return () => window.removeEventListener("wildcard:help", openHelp);
  }, [openHelp]);
  const reported = useRef(false);
  useEffect(() => {
    markPlayed(id);
    if (!reported.current && !local) {
      reported.current = true;
      reportSoloPlay(id);
    }
  }, [id, local]);
  const Game = ARCADE[id];

  return (
    <GameFrame testId="arcade-play">
      <GameHeader
        title={g.name}
        subtitle={<span className="truncate">{local ? "Two players · one device" : daily ? `${id === "runner" ? "Today's run" : "Daily deal"} · ${todayLocal()}` : id === "race" ? "Time trial · your best run is saved here" : "Solo · your best is saved here"}</span>}
        onBack={() => navigate(`/game/${id}`)}
        backLabel={`Back to ${g.name}`}
        onHelp={openHelp}
        menu={
          (id === "race" || id === "runner" || id === "sky") && <PlaySettings game={id} />
        }
      />
      <main className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain" data-testid="game-stage">
        <Suspense fallback={<div className="grid flex-1 place-items-center"><Spinner size={36} /></div>}>
        {local ? <LocalFour /> : Game ? <Game seed={seed} mode={daily ? "daily" : "solo"} onRestart={freshSeed} /> : null}
        </Suspense>
      </main>
      <HowToSheet id={id} open={help} start="controls" onClose={closeHelp} />
    </GameFrame>
  );
}

/** Four in a Row for two people passing one phone or sharing a laptop. */
function LocalFour() {
  const [s, setS] = useState(() => Four.newGame());
  const [names] = useState(["Player 1", "Player 2"]);
  const players: Player[] = [1, 2].map((n) => ({
    id: `local${n}`,
    name: names[n - 1],
    face: n === 1 ? "smile" : "cool",
    color: (n === 1 ? 1 : 4) as Player["color"],
    isHost: n === 1,
    ready: true,
    connection: "online",
    isBot: false,
    isYou: s.turn === n,
    car: { model: "sprinter", color: 1 },
    playing: true,
  }));
  const match: FourMatch = { kind: "four", seats: ["local1", "local2"], state: s, wins: [0, 0], game: 1, games: 1, over: false, startedAt: 0 };
  const drop = (col: number, turnNo: number) => {
    const r = Four.applyMove(s, s.turn as 1 | 2, col, turnNo);
    if (!r.ok) return sfx.bad();
    sfx.tap();
    setS(r.state);
    if (r.state.winner) sfx.win();
  };
  const w = s.winner;
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col items-center gap-3 px-3 py-3" data-testid="local-four">
      <p className="text-center text-lg font-extrabold" aria-live="polite">
        {w === "draw" ? "Board full: it's a draw." : w ? `${names[(w as number) - 1]} connects four!` : (
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-full" style={{ background: `var(--p${s.turn === 1 ? 1 : 4})` }} />
            {names[s.turn - 1]}'s turn
          </span>
        )}
      </p>
      <FitBox ratio={FOUR_RATIO} max={600}>
        <FourBoard match={match} players={players} onDrop={drop} />
      </FitBox>
      {!!w && (
        <Button variant="primary" icon="refresh" onClick={() => setS(Four.newGame())} data-testid="local-again">
          Play again
        </Button>
      )}
      <p className="shrink-0 text-sm text-ink-3">Pass the device after each move. Nothing is sent anywhere.</p>
    </div>
  );
}
