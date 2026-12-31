import { cn } from "../lib/cn";
import { SteerSettings } from "./SteerSettings";
import { Toggle } from "./primitives";
import { useSettings, type Graphics } from "../lib/settings";

const CHOICES: Array<[Graphics, string]> = [["auto", "Automatic"], ["low", "Performance"], ["medium", "Balanced"], ["high", "High"]];

/** How detailed the 3D games look. Automatic suits almost everyone. */
function RaceGraphics() {
  const { graphics, setGraphics } = useSettings();
  return (
    <div data-testid="race-graphics">
      <div className="font-semibold" id="race-graphics-h">
        3D graphics
      </div>
      <p className="mb-2 text-sm text-ink-3">For Kerb Rush, Terrace Dash, Rust Rumble and Sky Rush. Automatic picks what runs smoothly on this device.</p>
      <div role="radiogroup" aria-labelledby="race-graphics-h" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {CHOICES.map(([id, label]) => (
          <button
            key={id}
            role="radio"
            aria-checked={graphics === id}
            onClick={() => setGraphics(id)}
            className={cn("press h-11 rounded-control border-2 text-sm font-bold", graphics === id ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface-2 text-ink-2 hover:border-line-strong")}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One thumb less to hold down. */
function AutoGas() {
  const { autoGas, setAutoGas } = useSettings();
  return <Toggle checked={autoGas} onChange={setAutoGas} label="Kerb Rush: automatic gas" help="Your car keeps going by itself. You steer, drift and brake." />;
}

function RumbleGas() {
  const { rumbleGas, setRumbleGas } = useSettings();
  return <Toggle checked={rumbleGas} onChange={setRumbleGas} label="Rust Rumble: automatic gas" help="On a phone your truck drives by itself. You steer, ram and reverse." />;
}

function ShowSpeed() {
  const { showSpeed, setShowSpeed } = useSettings();
  return <Toggle checked={showSpeed} onChange={setShowSpeed} label="Show speed numbers" help="Pictures a second and network delay, at the top of Kerb Rush, Terrace Dash, Rust Rumble and Sky Rush. Handy when something feels slow." />;
}
function RunPads() {
  const { runPads, setRunPads } = useSettings();
  return <Toggle checked={runPads} onChange={setRunPads} label="Terrace Dash: buttons" help="Four buttons under the picture, as well as swipes." />;
}

function MotionBlur() {
  const { graphics, motionBlur, setMotionBlur } = useSettings();
  // Only High draws it, and Automatic may pick High.
  if (graphics === "low" || graphics === "medium") return null;
  return <Toggle checked={motionBlur} onChange={setMotionBlur} label="Terrace Dash: motion blur" help="The edges of the picture blur a little when you run fast. Drawn on High graphics only." />;
}

/** What a player can change about one of the moving games, or about all of them, wherever settings are shown. */
export function PlaySettings({ game }: { game?: "race" | "runner" | "rumble" | "sky" }) {
  const { lowData } = useSettings();
  return (
    <>
      {(!game || game === "race") && (
        <>
          <SteerSettings />
          <AutoGas />
        </>
      )}
      {(!game || game === "rumble") && <RumbleGas />}
      {(!game || game === "runner") && <RunPads />}
      {!lowData && <RaceGraphics />}
      {!lowData && (!game || game === "runner") && <MotionBlur />}
      <ShowSpeed />
    </>
  );
}
