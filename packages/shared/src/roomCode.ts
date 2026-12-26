/**
 * Room-code rules shared by client and (in Phase 3) server.
 * Alphabet drops 0, O, 1, I and L, which people misread on phones.
 * 31 symbols ^ 6 = 887,503,681 possible codes.
 */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;

/** Uppercase, drop spaces and dashes. "abc-23x" -> "ABC23X". */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "");
}

export type CodeCheck =
  | { ok: true; code: string }
  | { ok: false; reason: "length" | "chars"; badChars?: string[] };

export function checkCode(input: string): CodeCheck {
  const code = normalizeCode(input);
  const bad = [...new Set([...code].filter((c) => !CODE_ALPHABET.includes(c)))];
  if (bad.length) return { ok: false, reason: "chars", badChars: bad };
  if (code.length !== CODE_LENGTH) return { ok: false, reason: "length" };
  return { ok: true, code };
}

/**
 * DEMO ONLY. In the real product the server generates codes with
 * crypto.randomInt and reserves them atomically. This uses the browser's
 * crypto so the prototype never shows predictable codes.
 */
export function demoGenerateCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH * 2);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) {
    // Rejection sampling keeps every symbol equally likely (248 = 31 * 8).
    if (b < 248) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
    if (out.length === CODE_LENGTH) break;
  }
  return out.length === CODE_LENGTH ? out : demoGenerateCode();
}
