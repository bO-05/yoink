// Bot brains. Bots live inside the server process: they think on a timer, glance at gifts
// (everyone sees them "eyeing" things in real time), then open or yoink.

import type { BotPersona } from "../../src/shared/types.ts";
import type { Game, GiftState, PlayerState } from "./game.ts";

/** Stable pseudo-random 0..1 from a string, so a bot's taste is consistent all game. */
export function taste(a: string, b: string): number {
  let h = 2166136261;
  const s = a + "|" + b;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export function valueOf(bot: PlayerState, g: GiftState, game?: Game): number {
  // Personal taste, plus "desire contagion": a gift people fight over looks better.
  // Bots also like messing with the humans a little: that's who's actually at the party.
  const holderIsHuman = game ? !game.player(g.holderId)?.isBot : false;
  return taste(bot.id, g.id) * 0.75 + Math.min(g.steals, 3) * 0.12 + (holderIsHuman ? 0.18 : 0);
}

export type BotMove =
  | { kind: "open"; giftId: string; glance: string[] }
  | { kind: "steal"; giftId: string; glance: string[] }
  | { kind: "keep"; glance: string[] };

export function decide(game: Game, bot: PlayerState, random: () => number): BotMove {
  const persona = bot.persona;
  const greed = persona?.greed ?? 0.5;
  const turn = game.s.turn!;
  const stealable = game.stealable(bot.id);
  const pile = game.wrappedGifts();
  const glance: string[] = [];
  // Eye a couple of things for drama, favouring opened gifts.
  const candidates = [...stealable, ...pile];
  for (let i = 0; i < Math.min(3, candidates.length); i++) {
    glance.push(candidates[Math.floor(random() * candidates.length)].id);
  }
  const best = stealable.slice().sort((a, b) => valueOf(bot, b, game) - valueOf(bot, a, game))[0];

  if (turn.kind === "final") {
    const mine = game.gift(bot.giftId);
    const mineV = mine ? valueOf(bot, mine, game) : 0;
    if (best && valueOf(bot, best, game) > mineV + 0.25 * (1 - greed)) {
      glance.push(best.id);
      return { kind: "steal", giftId: best.id, glance };
    }
    return { kind: "keep", glance };
  }

  if (best) {
    // Steal chance grows with greed and with how much the bot wants the best target.
    // Tuned so an average table sees a yoink on roughly every other turn: that's the fun.
    const want = valueOf(bot, best, game);
    const p = Math.max(0.05, Math.min(0.9, 0.15 + greed * 0.55 + (want - 0.4) * 0.5));
    if (random() < p) {
      glance.push(best.id);
      return { kind: "steal", giftId: best.id, glance };
    }
  }
  // Like people, bots don't unwrap the present they brought (unless it's the last one).
  const notMine = pile.filter((g) => g.broughtBy !== bot.id);
  const choices = notMine.length ? notMine : pile;
  const pick = choices[Math.floor(random() * choices.length)];
  glance.push(pick.id);
  return { kind: "open", giftId: pick.id, glance };
}

export function line(
  persona: BotPersona | undefined,
  kind: keyof BotPersona["lines"],
  vars: Record<string, string>,
  random: () => number,
): string | undefined {
  const arr = persona?.lines[kind];
  if (!arr || arr.length === 0) return undefined;
  const raw = arr[Math.floor(random() * arr.length)];
  return raw.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}
