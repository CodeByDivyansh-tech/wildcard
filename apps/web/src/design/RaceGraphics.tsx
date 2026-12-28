import { cn } from "../lib/cn";
import { Toggle } from "./primitives";
import { useSettings, type Graphics } from "../lib/settings";

const CHOICES: Array<[Graphics, string]> = [["auto", "Automatic"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]];

/** How detailed Kerb Rush looks. Automatic suits almost everyone. */
export function RaceGraphics() {
  const { graphics, setGraphics } = useSettings();
  return (
    <div data-testid="race-graphics">
      <div className="font-semibold" id="race-graphics-h">
        Kerb Rush graphics
      </div>
      <p className="mb-2 text-sm text-ink-3">Automatic picks what runs smoothly on this device.</p>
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
export function AutoGas() {
  const { autoGas, setAutoGas } = useSettings();
  return <Toggle checked={autoGas} onChange={setAutoGas} label="Kerb Rush: automatic gas" help="Your car keeps going by itself. You steer, drift and brake." />;
}
