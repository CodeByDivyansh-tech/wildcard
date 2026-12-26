import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, checkCode, demoGenerateCode, normalizeCode } from "./roomCode";

describe("room codes", () => {
  it("alphabet has 31 unambiguous symbols", () => {
    expect(CODE_ALPHABET.length).toBe(31);
    for (const c of "0O1IL") expect(CODE_ALPHABET.includes(c)).toBe(false);
  });

  it("normalizes case, spaces and dashes", () => {
    expect(normalizeCode(" abc-23x ")).toBe("ABC23X");
  });

  it("rejects look-alike characters and wrong length", () => {
    expect(checkCode("ABCO23")).toEqual({ ok: false, reason: "chars", badChars: ["O"] });
    expect(checkCode("ABC23")).toEqual({ ok: false, reason: "length" });
    expect(checkCode("abc-23x")).toEqual({ ok: true, code: "ABC23X" });
  });

  it("demo generator only emits valid codes", () => {
    for (let i = 0; i < 500; i++) expect(checkCode(demoGenerateCode()).ok).toBe(true);
  });
});
