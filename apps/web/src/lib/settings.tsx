import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { TILT } from "../games/race/tilt";
import { STRINGS, type Lang, type StringKey } from "./strings";

type Theme = "light" | "dark";
/** How much the 3D race draws. "auto" lets the device decide. */
export type Graphics = "auto" | "low" | "medium" | "high";
/** How a phone steers in Kerb Rush. Kept under a new name since buttons became the usual way, so everyone starts with them. */
export type Steer = "tilt" | "drag" | "buttons";
export type Sense = "low" | "medium" | "high";

interface Settings {
  theme: Theme;
  toggleTheme: () => void;
  lowData: boolean;
  setLowData: (v: boolean) => void;
  graphics: Graphics;
  setGraphics: (g: Graphics) => void;
  /** Kerb Rush: the car keeps the gas on by itself. */
  autoGas: boolean;
  setAutoGas: (v: boolean) => void;
  /** Rust Rumble on a phone: the truck drives by itself, and you steer and ram. */
  rumbleGas: boolean;
  setRumbleGas: (v: boolean) => void;
  steer: Steer;
  setSteer: (v: Steer) => void;
  steerSense: Sense;
  setSteerSense: (v: Sense) => void;
  /** Degrees of tilt for full steering. */
  tiltFull: number;
  setTiltFull: (v: number) => void;
  /** Terrace Dash: four buttons under the picture as well as swipes. */
  runPads: boolean;
  setRunPads: (v: boolean) => void;
  /** Terrace Dash: the edges of the picture blur a little at speed. */
  motionBlur: boolean;
  setMotionBlur: (v: boolean) => void;
  /** Live speed numbers over the games that move. */
  showSpeed: boolean;
  setShowSpeed: (v: boolean) => void;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
}

const Ctx = createContext<Settings | null>(null);

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage can be unavailable (private mode, embedded frames) */
  }
}
function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"));
  const [lowData, setLowDataState] = useState(() => document.documentElement.dataset.lowdata === "1");
  const [graphics, setGraphics] = useState<Graphics>(() => (["low", "medium", "high"] as const).find((g) => g === load("toli.graphics")) ?? "auto");
  const [autoGas, setAutoGas] = useState(() => load("toli.autoGas") === "1");
  const [rumbleGas, setRumbleGas] = useState(() => load("toli.rumbleGas") !== "0");
  const [steer, setSteer] = useState<Steer>(() => (["tilt", "drag", "buttons"] as const).find((x) => x === load("toli.steerBy")) ?? "buttons");
  const [steerSense, setSteerSense] = useState<Sense>(() => (["low", "medium", "high"] as const).find((x) => x === load("toli.steerSense")) ?? "medium");
  const [tiltFull, setTiltFull] = useState(() => {
    const v = Number(load("toli.tiltFull"));
    return v >= TILT.min && v <= TILT.max ? v : TILT.start;
  });
  const [runPads, setRunPads] = useState(() => load("toli.runPads") === "1");
  const [motionBlur, setMotionBlur] = useState(() => load("toli.motionBlur") !== "0");
  const [showSpeed, setShowSpeed] = useState(() => load("toli.showSpeed") === "1");
  const [lang, setLangState] = useState<Lang>(() => (load("toli.lang") === "hi" ? "hi" : "en"));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    store("toli.theme", theme);
  }, [theme]);

  useEffect(() => {
    if (lowData) document.documentElement.dataset.lowdata = "1";
    else delete document.documentElement.dataset.lowdata;
    store("toli.lowData", lowData ? "1" : "0");
  }, [lowData]);

  useEffect(() => store("toli.graphics", graphics), [graphics]);
  useEffect(() => store("toli.autoGas", autoGas ? "1" : "0"), [autoGas]);
  useEffect(() => store("toli.rumbleGas", rumbleGas ? "1" : "0"), [rumbleGas]);
  useEffect(() => store("toli.steerBy", steer), [steer]);
  useEffect(() => store("toli.steerSense", steerSense), [steerSense]);
  useEffect(() => store("toli.tiltFull", String(tiltFull)), [tiltFull]);
  useEffect(() => store("toli.runPads", runPads ? "1" : "0"), [runPads]);
  useEffect(() => store("toli.motionBlur", motionBlur ? "1" : "0"), [motionBlur]);
  useEffect(() => store("toli.showSpeed", showSpeed ? "1" : "0"), [showSpeed]);

  useEffect(() => {
    document.documentElement.lang = lang;
    store("toli.lang", lang);
  }, [lang]);

  const t = useCallback(
    (key: StringKey, vars?: Record<string, string | number>) => {
      let s: string = STRINGS[lang][key] ?? STRINGS.en[key];
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
      return s;
    },
    [lang],
  );

  const value = useMemo<Settings>(
    () => ({
      theme,
      toggleTheme: () => setTheme((x) => (x === "dark" ? "light" : "dark")),
      lowData,
      setLowData: setLowDataState,
      graphics,
      setGraphics,
      autoGas,
      setAutoGas,
      rumbleGas,
      setRumbleGas,
      steer,
      setSteer,
      steerSense,
      setSteerSense,
      tiltFull,
      setTiltFull,
      runPads,
      setRunPads,
      motionBlur,
      setMotionBlur,
      showSpeed,
      setShowSpeed,
      lang,
      setLang: setLangState,
      t,
    }),
    [theme, lowData, graphics, autoGas, rumbleGas, steer, steerSense, tiltFull, runPads, motionBlur, showSpeed, lang, t],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): Settings {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSettings outside SettingsProvider");
  return v;
}
