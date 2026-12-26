import { useState } from "react";
import * as Pool from "@toli/shared/games/pool";
import { StageButton, StageCard } from "../../design/GameShell";
import { saveBest, useArcade } from "../../lib/arcadeStore";
import { sfx } from "../../lib/sound";
import type { ArcadeProps } from "../arcade/types";
import { PoolTable, type Replay } from "./PoolTable";

/**
 * Solo practice: break, then clear all fifteen balls with the 8 last, in as
 * few shots as you can. Scratches and early 8s cost a penalty shot. The same
 * physics as online play, run on this device.
 */
export function PoolPractice({ seed }: ArcadeProps) {
  const [game, setGame] = useState(() => Pool.newPractice(seed));
  const [replay, setReplay] = useState<Replay | null>(null);
  const [busy, setBusy] = useState(false);
  const [isBest, setIsBest] = useState(false);
  const best = useArcade().best["pool:practice"];

  const shoot = (shot: Pool.Shot) => {
    const r = Pool.practiceShot(game, shot);
    if (!r.ok) {
      sfx.bad();
      return;
    }
    setReplay({ key: r.state.shots, start: r.state.last!.start, shot: r.state.last!.shot });
    setBusy(true);
    setGame(r.state);
    if (r.state.done) {
      const total = r.state.shots + r.state.penalties;
      setIsBest(saveBest("pool:practice", total, `Cleared in ${total} shots`, (a, b) => a < b));
    }
  };
  const left = game.balls.filter((b) => b.on && b.id !== 0).length;
  const status = busy
    ? "Shot in play…"
    : game.last?.events.length
      ? game.last.events.join(" · ")
      : game.shots === 0
        ? "Break: aim at the rack and hit it hard"
        : left === 1
          ? "Now the 8"
          : "Your shot: any ball, the 8 last";
  const restart = () => {
    setGame(Pool.newPractice((Date.now() >>> 0) % 2147483647));
    setReplay(null);
    setBusy(false);
    setIsBest(false);
  };

  return (
    <div className="relative flex min-h-0 w-full flex-1 flex-col" data-testid="pool-practice">
      <PoolTable
        balls={game.balls}
        replay={replay}
        onReplayDone={() => setBusy(false)}
        canShoot={!busy && !game.done}
        ballInHand={game.ballInHand}
        kitchen={game.kitchen}
        legal={game.balls.filter((b) => b.on && b.id !== 0 && (b.id !== 8 || left === 1)).map((b) => b.id)}
        onShoot={shoot}
        status={status}
        top={
          <div className="flex shrink-0 items-center justify-center gap-5 px-3 pt-2 text-sm" data-testid="pool-practice-hud">
            <span>
              <b className="font-display tabular text-lg">{game.shots}</b> shots
            </span>
            <span>
              <b className="font-display tabular text-lg">{game.penalties}</b> penalties
            </span>
            <span>
              <b className="font-display tabular text-lg">{left}</b> balls left
            </span>
            {best && <span className="hidden text-[#a19d92] min-[400px]:inline">Best {best.label.replace("Cleared in ", "")}</span>}
          </div>
        }
      />
      {game.done && !busy && (
        <StageCard testId="pool-practice-done">
          <p className="text-xs font-bold tracking-wide uppercase opacity-70">Table cleared</p>
          <p className="font-display text-4xl font-extrabold">{game.shots + game.penalties} shots</p>
          <p className="text-sm opacity-80">
            {game.shots} played · {game.penalties} penalties
          </p>
          {isBest ? <p className="rounded-full bg-[#c99a3b] px-3 py-1 text-sm font-extrabold text-[#1f1604]">New personal best</p> : best && <p className="text-sm">Your best: {best.label}</p>}
          <StageButton icon="refresh" onClick={restart} testId="pool-practice-again">
            Rack them up again
          </StageButton>
        </StageCard>
      )}
    </div>
  );
}
