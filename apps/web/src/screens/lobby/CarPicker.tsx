import { lazy, Suspense, useEffect } from "react";
import { CAR_MODELS, type CarModel } from "@toli/shared";
import { PLAYER_COLORS, type PlayerColor } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { isTouch, SteerSettings } from "../../design/SteerSettings";
import { cn } from "../../lib/cn";
import { useRoomClient } from "../../room/RoomProvider";
import type { Player } from "../../room/types";
import { PLAYER_HEX } from "../../three/colors";
import { useDecorative3D } from "../../three/support";

const CarPreview = lazy(() => import("../../three/CarPreview"));
const CAR_LABEL: Record<CarModel, string> = { sprinter: "Sprinter", buggy: "Buggy", rocket: "Rocket" };

/** Shown when Kerb Rush is on tonight's table. */
export function CarPicker({ me }: { me: Player }) {
  const client = useRoomClient();
  const show3D = useDecorative3D();
  // Fetch the race itself while everyone is still choosing, so it opens at once.
  useEffect(() => {
    if (show3D) void import("../../games/race/RaceCanvas3D").catch(() => {});
  }, [show3D]);
  const set = (model: CarModel, color: PlayerColor) =>
    client.send("car", { model, color });
  return (
    <section aria-labelledby="car-h" className="grid gap-x-5 gap-y-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-[220px_minmax(0,1fr)]" data-testid="car-picker">
      <div className="h-36 overflow-hidden rounded-control bg-bg-2 sm:h-full">
        {show3D ? (
          <Suspense fallback={null}>
            <CarPreview model={me.car.model} color={me.car.color} />
          </Suspense>
        ) : (
          <div className="grid h-full place-items-center">
            <Icon name="car" size={72} style={{ color: PLAYER_HEX[me.car.color] }} />
          </div>
        )}
      </div>
      <div className="min-w-0">
        <h2 id="car-h" className="mb-2 font-bold">
          Your car
        </h2>
        <div role="radiogroup" aria-label="Car model" className="grid grid-cols-3 gap-2">
          {CAR_MODELS.map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={me.car.model === m}
              onClick={() => set(m, me.car.color)}
              className={cn("press h-11 rounded-control border-2 text-sm font-bold", me.car.model === m ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface-2 text-ink-2 hover:border-line-strong")}
            >
              {CAR_LABEL[m]}
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label="Car colour" className="mt-3 flex flex-wrap gap-1.5">
          {PLAYER_COLORS.map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={me.car.color === c}
              aria-label={`Colour ${c}`}
              onClick={() => set(me.car.model, c)}
              className={cn("press h-[34px] w-[34px] rounded-full border-[3px]", me.car.color === c ? "border-ink" : "border-transparent")}
              style={{ background: `var(--p${c})` }}
            />
          ))}
        </div>
        <p className="mt-2 text-sm text-ink-3">All cars drive the same.</p>
      </div>
      {isTouch() && (
        <div className="border-t border-line pt-3 sm:col-span-2">
          <SteerSettings />
        </div>
      )}
    </section>
  );
}
