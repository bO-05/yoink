// Bot brains. Bots live inside the server process: they glide cursors, glance at gifts,
// decide with personality, pull in live Tug-of-War duels, and never repeat a quip in a game.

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
  // Personal taste + "desire contagion" + gentle preference for keeping human players in the action.
  const holderIsHuman = game ? !game.player(g.holderId)?.isBot : false;
  const rarityBoost = g.rarity === "LEGENDARY" ? 0.14 : g.rarity === "CURSED" ? 0.08 : 0;
  return taste(bot.id, g.id) * 0.72 + Math.min(g.steals, 3) * 0.12 + rarityBoost + (holderIsHuman ? 0.2 : 0);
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
  const candidates = [...stealable, ...pile];
  for (let i = 0; i < Math.min(3, candidates.length); i++) {
    glance.push(candidates[Math.floor(random() * candidates.length)].id);
  }
  const best = stealable.slice().sort((a, b) => valueOf(bot, b, game) - valueOf(bot, a, game))[0];

  if (turn.kind === "final") {
    const mine = game.gift(bot.giftId);
    const mineV = mine ? valueOf(bot, mine, game) : 0;
    if (best && valueOf(bot, best, game) > mineV + 0.22 * (1 - greed)) {
      glance.push(best.id);
      return { kind: "steal", giftId: best.id, glance };
    }
    return { kind: "keep", glance };
  }

  if (best) {
    const want = valueOf(bot, best, game);
    const p = Math.max(0.08, Math.min(0.92, 0.18 + greed * 0.55 + (want - 0.4) * 0.5));
    if (random() < p) {
      glance.push(best.id);
      return { kind: "steal", giftId: best.id, glance };
    }
  }
  const notMine = pile.filter((g) => g.broughtBy !== bot.id);
  const choices = notMine.length ? notMine : pile;
  const pick = choices[Math.floor(random() * choices.length)];
  glance.push(pick.id);
  return { kind: "open", giftId: pick.id, glance };
}

/**
 * Pick a bot line: prefers gift-specific AI reactions first (so bots actually comment on
 * a player's custom gift!), avoids repeating any line already used in this room.
 */
export function line(
  persona: BotPersona | undefined,
  kind: keyof BotPersona["lines"],
  vars: Record<string, string>,
  random: () => number,
  used?: Set<string>,
  giftReactions?: string[],
): string | undefined {
  if ((kind === "open" || kind === "steal") && giftReactions?.length) {
    const freshAi = used ? giftReactions.filter((r) => !used.has(r)) : giftReactions;
    if (freshAi.length) {
      const pick = freshAi[Math.floor(random() * freshAi.length)];
      used?.add(pick);
      return pick;
    }
  }
  const arr = persona?.lines[kind];
  if (!arr || arr.length === 0) return undefined;
  const fresh = used ? arr.filter((r) => !used.has(`${persona?.id}:${kind}:${r}`)) : arr;
  const pool = fresh.length ? fresh : arr;
  const raw = pool[Math.floor(random() * pool.length)];
  used?.add(`${persona?.id}:${kind}:${raw}`);
  return raw.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}

/** How fiercely a bot pulls per 50ms tick in a YOINK Showdown duel. */
export function botDuelPullChance(bot: PlayerState, isThief: boolean): number {
  const greed = bot.persona?.greed ?? 0.5;
  // ~4-7 taps/sec equivalent: humans tapping actively beat bots ~80% of the time, idle humans lose!
  return (isThief ? 0.24 : 0.2) + greed * 0.14;
}
