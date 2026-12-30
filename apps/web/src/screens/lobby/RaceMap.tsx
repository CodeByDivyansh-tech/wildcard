import { useState } from "react";
import { Race } from "@toli/shared";
import { Button } from "../../design/Button";
import { Icon } from "../../design/Icon";
import { Modal, Segmented } from "../../design/primitives";
import { kilometres, lapSeconds, PLACE_INFO, roughly } from "../../games/race/garage";
import { placePicture, TrackPicker } from "../../games/race/TrackPicker";
import { useRoomClient } from "../../room/RoomProvider";
import type { RoomState } from "../../room/types";

/** Where to race, how far, and which way round. */
export function RaceRules({ room, isHost }: { room: RoomState; isHost: boolean }) {
  const client = useRoomClient();
  const set = (settings: Record<string, unknown>) => client.send("settings", { settings });
  const { raceTrack: track, raceLaps } = room.settings;
  // A lap of a long route is worth about three of a short one, so there it is one lap or two.
  const long = track !== "random" && Race.isLong(track), laps = long ? (Race.lapsOn(track, raceLaps) === 1 ? 1 : 3) : raceLaps;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Laps</span>
        <Segmented<number>
          label="Laps"
          options={long ? [1, 3] : [1, 2, 3]}
          value={laps}
          onChange={(v) => set({ raceLaps: v })}
          format={(v) => {
            const n = long ? Race.lapsOn(track, v) : v;
            return `${n} lap${n > 1 ? "s" : ""}`;
          }}
          disabled={!isHost}
        />
        {track === "random" && <p className="text-sm text-ink-3">Long routes run fewer laps, so a race takes about as long anywhere.</p>}
      </div>
      <TrackPicker value={track} random disabled={!isHost} onChange={(v) => set({ raceTrack: v })} />
    </div>
  );
}

/** The chosen map in the lobby, and the way to change it. */
export function RaceMap({ room, isHost }: { room: RoomState; isHost: boolean }) {
  const [open, show] = useState(false);
  const { raceTrack: track, raceLaps } = room.settings;
  const place = track === "random" ? null : Race.placeOf(track), laps = place ? Race.lapsOn(place, raceLaps) : raceLaps;
  return (
    <section aria-labelledby="map-h" className="flex items-center gap-3 rounded-card border border-line bg-surface p-3" data-testid="race-map">
      <span className="grid h-[72px] w-[128px] shrink-0 place-items-center overflow-hidden rounded-control bg-bg-2 max-[400px]:w-[96px]">{place ? <img src={placePicture(place)} alt="" width={480} height={270} className="h-full w-full object-cover" /> : <Icon name="shuffle" size={28} />}</span>
      <div className="min-w-0 flex-1">
        <h2 id="map-h" className="font-bold leading-tight">
          {place ? Race.TRACK_NAMES[place] : "Surprise us"}
        </h2>
        <p className="tabular text-sm text-ink-2">{place ? `${PLACE_INFO[place].look}${Race.isReversed(track as Race.TrackId) ? ", reversed" : ""}. ${(kilometres(place) * laps).toFixed(1)} km, about ${roughly(lapSeconds(place) * laps)}. After this race, a new map` : "A different place each race"}</p>
      </div>
      <Button variant="outline" size="sm" onClick={() => show(true)} data-testid="change-map">
        {isHost ? "Change" : "Look"}
      </Button>
      <Modal open={open} onClose={() => show(false)} title="Choose a map" wide footer={<Button variant="primary" onClick={() => show(false)} data-testid="map-done">Done</Button>}>
        {!isHost && <p className="mb-3 text-sm text-ink-2">Only the host can change the map.</p>}
        <RaceRules room={room} isHost={isHost} />
      </Modal>
    </section>
  );
}
