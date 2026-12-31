import { useEffect, useRef, useState } from "react";
import { useSettings } from "../../lib/settings";
import { useMuted } from "../../lib/sound";
import { hasWebGL } from "../../three/support";
import { SpeedMeter } from "../../design/SpeedMeter";
import { perf } from "../../lib/perf";
import { letGo, turnSideways, usePhoneSideways } from "../race/sideways";
import { No3D } from "./No3D";
import { startSky, type SkyHandle } from "./play";

/** Sky Rush alone: speed race and armed race, on this device. */
export default function SkySolo() {
  const { lowData, graphics } = useSettings(), [muted] = useMuted(), sideways = usePhoneSideways();
  const box = useRef<HTMLDivElement>(null), game = useRef<SkyHandle | null>(null), look = useRef(graphics), [lost, setLost] = useState(false), can3D = hasWebGL() && !lost;
  look.current = lowData ? "low" : graphics;
  useEffect(() => {
    if (!can3D || !box.current) return;
    const g = (game.current = startSky(box.current, { files: `${import.meta.env.BASE_URL}sky/`, solo: true, look: () => look.current, muted, sideways: () => void turnSideways(), onLost: () => setLost(true), onHelp: () => window.dispatchEvent(new Event("wildcard:help")), onFrame: (dt) => { if (dt > 0 && dt < 0.3) perf.log.add(dt * 1000); if (game.current) perf.look = game.current.pace; } }));
    g.ready.catch(() => {});
    return () => { game.current = null; g.dispose(); letGo(); };
    // One world for as long as the page is open; settings are passed on below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can3D]);
  useEffect(() => game.current?.setMuted(muted), [muted]);
  useEffect(() => game.current?.setLook(), [graphics, lowData]);
  return (
    <div className={sideways ? "fixed inset-0 z-[31]" : "relative min-h-0 flex-1"} data-testid="sky-solo">
      <div ref={box} className="no-callout absolute inset-0" />
      {!can3D && <No3D lost={lost} />}
      <SpeedMeter />
    </div>
  );
}
