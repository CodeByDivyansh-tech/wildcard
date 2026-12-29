import { useEffect } from "react";
import type { CarModel } from "@toli/shared";
import { PLAYER_COLORS, type PlayerColor } from "../../design/Avatar";
import { isTouch, SteerSettings } from "../../design/SteerSettings";
import { CarChooser } from "../../games/race/CarChooser";
import { keepCar, lastCar } from "../../games/race/garage";
import { cn } from "../../lib/cn";
import { useRoomClient } from "../../room/RoomProvider";
import type { Player } from "../../room/types";
import { useDecorative3D } from "../../three/support";

/** Shown when Kerb Rush is on tonight's table. */
export function CarPicker({ me }: { me: Player }) {
  const client = useRoomClient();
  const show3D = useDecorative3D();
  // Fetch the race itself while everyone is still choosing, so it opens at once.
  useEffect(() => {
    if (show3D) void import("../../games/race/RaceCanvas3D").catch(() => {});
  }, [show3D]);
  const set = (model: CarModel, color: PlayerColor) => client.send("car", { model, color });
  // Bring the car you drove last time.
  useEffect(() => {
    const was = lastCar();
    if (was && was !== me.car.model) set(was, me.car.color);
    // Only on arriving; after that the choice is yours.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <section aria-labelledby="car-h" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4" data-testid="car-picker">
      <h2 id="car-h" className="font-bold">
        Your car
      </h2>
      <CarChooser
        model={me.car.model}
        color={me.car.color}
        onChange={(m) => {
          keepCar(m);
          set(m, me.car.color);
        }}
      >
        <div role="radiogroup" aria-label="Car colour" className="flex flex-wrap gap-1.5">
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
      </CarChooser>
      {isTouch() && (
        <div className="border-t border-line pt-3">
          <SteerSettings />
        </div>
      )}
    </section>
  );
}
