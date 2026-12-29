import { lazy, Suspense, type ReactNode } from "react";
import { CAR_MODELS, type CarModel } from "@toli/shared";
import { PLAYER_COLORS, type PlayerColor } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { cn } from "../../lib/cn";
import { PLAYER_HEX } from "../../three/colors";
import { useDecorative3D } from "../../three/support";
import { CAR_INFO, traits } from "./garage";

const CarPreview = lazy(() => import("../../three/CarPreview"));

/** Choosing a car: the real one on a stand you can turn, and what it is good at. */
export function CarChooser({ model, color, onChange, children }: { model: CarModel; color: number; onChange: (m: CarModel) => void; /** Anything more to choose, such as the colour. */ children?: ReactNode }) {
  const show3D = useDecorative3D(), info = CAR_INFO[model];
  return (
    <div className="grid gap-x-5 gap-y-3 sm:grid-cols-[minmax(0,300px)_minmax(0,1fr)]" data-testid="car-chooser">
      <div className="flex flex-col gap-3">
        <div className="h-48 overflow-hidden sm:h-56 rounded-control bg-bg-2">
          {show3D ? (
            <Suspense fallback={null}>
              <CarPreview model={model} color={color} />
            </Suspense>
          ) : (
            <div className="grid h-full place-items-center">
              <Icon name="car" size={72} style={{ color: PLAYER_HEX[color] }} />
            </div>
          )}
        </div>
        <div aria-live="polite">
          <p className="font-display text-lg font-extrabold leading-tight">
            {info.name} <span className="font-body text-sm font-semibold text-ink-3">{info.kind}</span>
          </p>
          <p className="text-sm text-ink-2">{info.about}</p>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div role="radiogroup" aria-label="Car model" className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-4">
          {CAR_MODELS.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={model === m} onClick={() => onChange(m)} data-car={m} className={cn("press h-11 rounded-control border-2 text-sm font-bold", model === m ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface-2 text-ink-2 hover:border-line-strong")}>
              {CAR_INFO[m].name}
            </button>
          ))}
        </div>
        {children}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-sm" data-testid="car-traits">
          {traits(model).map((t) => (
            <div key={t.name} className="contents">
              <dt className="text-ink-2">{t.name}</dt>
              <dd className="h-2 overflow-hidden rounded-full bg-surface-3">
                <span className="sr-only">{Math.round(t.value * 10)} out of 10</span>
                <span aria-hidden className="block h-full origin-left rounded-full bg-accent transition-transform duration-300" style={{ transform: `scaleX(${t.value})` }} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** The colour of the paint. */
export function CarColours({ value, onChange }: { value: number; onChange: (c: PlayerColor) => void }) {
  return (
    <div role="radiogroup" aria-label="Car colour" className="flex flex-wrap gap-1.5" data-testid="car-colours">
      {PLAYER_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={`Colour ${c}`}
          data-colour={c}
          onClick={() => onChange(c)}
          className={cn("press h-11 w-11 rounded-full border-[3px]", value === c ? "border-ink" : "border-transparent")}
          style={{ background: `var(--p${c})`, backgroundClip: "padding-box" }}
        />
      ))}
    </div>
  );
}
