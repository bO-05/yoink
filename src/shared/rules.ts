import type { Settings, WrapPattern, WrapStyle } from "./types.ts";

export const LIMITS = {
  name: 18,
  giftTitle: 40,
  hint: 64,
  minPlayers: 3,
  maxPlayers: 16,
  maxMsgBytes: 2048,
} as const;

export const DEFAULT_SETTINGS: Settings = {
  turnSeconds: 40,
  maxSteals: 3,
  wrapSeconds: 120,
};

export const TURN_OPTIONS = [20, 40, 90] as const;
export const STEAL_OPTIONS = [2, 3, 4] as const;

export function clampSettings(s: Settings): Settings {
  const pick = <T extends number>(v: number, opts: readonly T[], d: T): T =>
    (opts as readonly number[]).includes(v) ? (v as T) : d;
  return {
    turnSeconds: pick(Number(s.turnSeconds), TURN_OPTIONS, 40),
    maxSteals: pick(Number(s.maxSteals), STEAL_OPTIONS, 3),
    wrapSeconds: 120,
  };
}

export const PATTERNS: WrapPattern[] = ["stripes", "dots", "plaid", "stars", "candy", "zigzag", "snow", "kraft"];

// Wrapping paper base colors and ribbon colors (hand-tuned to read on the dark table).
export const PAPER_COLORS = [
  "#e63946", // cranberry
  "#1f8a5b", // pine
  "#2f6fde", // midnight blue
  "#f2b134", // gold
  "#8e44ad", // plum
  "#f28ab2", // sugar pink
  "#14b8c4", // frost teal
  "#f4ede1", // snow white
] as const;

export const RIBBON_COLORS = ["#ffd166", "#fffaf0", "#e63946", "#2ec27e", "#c0c6d4", "#7c3aed"] as const;

export const PLAYER_COLORS = [
  "#ff6b6b",
  "#ffd166",
  "#06d6a0",
  "#4cc9f0",
  "#b794f6",
  "#ff9f1c",
  "#f78fb3",
  "#7bd389",
  "#5aa9e6",
  "#e9c46a",
  "#f4845f",
  "#9bf6ff",
  "#caffbf",
  "#ffc6ff",
  "#bdb2ff",
  "#fdffb6",
] as const;

export function isValidWrap(w: unknown): w is WrapStyle {
  if (!w || typeof w !== "object") return false;
  const x = w as WrapStyle;
  return (
    PATTERNS.includes(x.pattern) &&
    Number.isInteger(x.paper) &&
    x.paper >= 0 &&
    x.paper < PAPER_COLORS.length &&
    Number.isInteger(x.ribbon) &&
    x.ribbon >= 0 &&
    x.ribbon < RIBBON_COLORS.length
  );
}

// Consonants only (minus easily confused letters) so codes never spell words.
export const CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";
export const CODE_RE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/;

export function normalizeCode(raw: string): string {
  return (raw || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

const BLOCK = [
  "fuck",
  "shit",
  "cunt",
  "nigg",
  "fag",
  "bitch",
  "whore",
  "slut",
  "rape",
  "nazi",
  "dick",
  "cock",
  "pussy",
  "penis",
  "vagina",
  "porn",
];

/** Trim, collapse whitespace, strip control chars, cap length, mask a few slurs. */
export function sanitizeText(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  let s = raw
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(s);
  if (chars.length > max) s = chars.slice(0, max).join("").trim();
  for (const w of BLOCK) {
    const re = new RegExp(w, "gi");
    s = s.replace(re, (m) => m[0] + "★".repeat(Math.max(1, m.length - 1)));
  }
  return s;
}
