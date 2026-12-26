import { randomInt } from "node:crypto";
import { CODE_ALPHABET, CODE_LENGTH } from "@toli/shared";

/**
 * Room codes: 6 symbols from a 31-letter alphabet (887,503,681 codes),
 * drawn with crypto.randomInt and reserved before the room is created.
 * A closed code is not reused for 24 hours, so an old invite link can never
 * land someone in a stranger's room.
 */
const live = new Set<string>();
const retired = new Map<string, number>(); // code -> time it may be reused
const RETIRE_MS = 24 * 60 * 60 * 1000;

export function reserveCode(): string {
  const now = Date.now();
  for (const [c, until] of retired) if (until < now) retired.delete(c);
  for (let attempt = 0; attempt < 5; attempt++) {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!live.has(code) && !retired.has(code)) {
      live.add(code);
      return code;
    }
  }
  throw new Error("could not reserve a room code");
}

export function releaseCode(code: string) {
  live.delete(code);
  retired.set(code, Date.now() + RETIRE_MS);
}

export function codeState(code: string): "live" | "retired" | "unknown" {
  if (live.has(code)) return "live";
  const until = retired.get(code);
  return until && until > Date.now() ? "retired" : "unknown";
}
