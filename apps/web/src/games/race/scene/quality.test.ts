import { afterEach, describe, expect, it, vi } from "vitest";
import { autoLevel, rememberSlow } from "./quality";

function device(o: { touch: boolean; cores: number; memory?: number; saved?: string; chip?: string }) {
  const gl = { getExtension: () => null, getParameter: () => o.chip ?? "Adreno (TM) 640", RENDERER: 1 };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => gl }) });
  const saved = new Map(o.saved ? [["toli.raceLevel", o.saved]] : []);
  vi.stubGlobal("matchMedia", () => ({ matches: o.touch }));
  vi.stubGlobal("navigator", { hardwareConcurrency: o.cores, deviceMemory: o.memory });
  vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
}
afterEach(() => vi.unstubAllGlobals());

describe("automatic race graphics", () => {
  it("starts careful on phones and full on strong computers", () => {
    device({ touch: true, cores: 4 });
    expect(autoLevel()).toBe("low");
    device({ touch: true, cores: 8, memory: 6 });
    expect(autoLevel()).toBe("medium");
    device({ touch: false, cores: 4 });
    expect(autoLevel()).toBe("medium");
    device({ touch: false, cores: 12, memory: 8 });
    expect(autoLevel()).toBe("high");
  });
  it("after a slow race, starts one level lower next time and never below low", () => {
    device({ touch: false, cores: 12, memory: 8 });
    rememberSlow("high");
    expect(autoLevel()).toBe("medium");
    rememberSlow("medium");
    expect(autoLevel()).toBe("low");
    rememberSlow("low");
    expect(autoLevel()).toBe("low");
  });
  it("stays low on a computer without a graphics chip, however many cores it has", () => {
    device({ touch: false, cores: 16, memory: 16, chip: "Google SwiftShader" });
    expect(autoLevel()).toBe("low");
  });
  it("ignores a broken saved value", () => {
    device({ touch: true, cores: 8, saved: "ultra" });
    expect(autoLevel()).toBe("medium");
  });
});
