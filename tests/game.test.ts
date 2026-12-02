import { describe, expect, it } from "vitest";
import { createRoom, Game, GameError } from "../netlify/server/game.ts";
import { decide } from "../netlify/server/bots.ts";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function setup(n: number, seed = 1, maxSteals = 3) {
  let t = 1_000_000;
  let idc = 0;
  const random = rng(seed);
  const deps = { now: () => (t += 10), random, id: () => `id${++idc}` };
  const g = new Game(createRoom("BCDF", deps), deps);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push(g.join({ name: `P${i}`, avatar: "fox", isBot: i > 0 }).id);
  g.s.settings.maxSteals = maxSteals;
  g.start(ids[0]);
  for (const id of ids) g.wrap(id, { title: `Gift ${id}`, icon: "fox", hint: "", wrap: { pattern: "dots", paper: 0, ribbon: 0 } });
  g.beginPlay();
  return { g, ids, random };
}

describe("white elephant rules", () => {
  it("rejects starting with too few players", () => {
    const deps = { now: () => 1, random: Math.random, id: () => Math.random().toString(36).slice(2) };
    const g = new Game(createRoom("BCDF", deps), deps);
    const a = g.join({ name: "A", avatar: "fox" });
    g.join({ name: "B", avatar: "fox" });
    expect(() => g.start(a.id)).toThrow(GameError);
  });

  it("first human is host and names are unique", () => {
    const deps = { now: () => 1, random: Math.random, id: () => Math.random().toString(36).slice(2) };
    const g = new Game(createRoom("BCDF", deps), deps);
    const a = g.join({ name: "Sam", avatar: "fox" });
    const b = g.join({ name: "sam", avatar: "fox" });
    expect(g.s.hostId).toBe(a.id);
    expect(b.name).not.toBe("sam");
  });

  it("hides wrapped gift contents and the bringer until the reveal", () => {
    const { g } = setup(4);
    const view = g.view(0);
    for (const gift of view.gifts) {
      expect(gift.title).toBeUndefined();
      expect(gift.broughtBy).toBeUndefined();
    }
  });

  it("steal gives the victim the next turn and blocks instant steal-back", () => {
    const { g } = setup(4);
    const first = g.s.turn!.playerId;
    const pile = g.wrappedGifts();
    g.open(first, pile[0].id);
    const second = g.s.turn!.playerId;
    g.steal(second, pile[0].id);
    expect(g.s.turn!.playerId).toBe(first);
    expect(g.s.turn!.kind).toBe("stolen");
    expect(() => g.steal(first, pile[0].id)).toThrow(/take-backs/);
  });

  it("freezes a gift after maxSteals", () => {
    const { g } = setup(5, 7, 2);
    const o = g.s.order;
    const [g0, g1] = g.wrappedGifts();
    g.open(o[0], g0.id); // p0 has g0
    g.steal(o[1], g0.id); // p1 steals g0, p0's turn
    g.open(o[0], g1.id); // p0 opens g1 -> p2's turn
    g.steal(o[2], g0.id); // p2 steals g0 (2nd steal) -> frozen
    expect(g.gift(g0.id)!.frozen).toBe(true);
    expect(() => g.steal(o[1], g0.id)).toThrow(/frozen/);
  });

  it("random full games always terminate with one gift per player", () => {
    for (let seed = 1; seed <= 1500; seed++) {
      const n = 3 + (seed % 14);
      const { g, ids, random } = setup(n, seed, 2 + (seed % 3));
      let moves = 0;
      while (g.s.phase === "playing") {
        const t = g.s.turn!;
        const p = g.player(t.playerId)!;
        const move = decide(g, p, random);
        if (move.kind === "open") g.open(p.id, move.giftId);
        else if (move.kind === "steal") g.steal(p.id, move.giftId);
        else g.keep(p.id);
        if (++moves > 500) throw new Error(`no termination seed ${seed}`);
      }
      expect(g.s.phase).toBe("reveal");
      const holders = g.s.gifts.map((x) => x.holderId);
      expect(new Set(holders).size).toBe(ids.length);
      expect(g.s.gifts.every((x) => x.opened)).toBe(true);
      for (const id of ids) expect(g.player(id)!.giftId).toBeDefined();
      expect(g.s.recap).not.toBeNull();
      for (const gift of g.s.gifts) expect(gift.steals).toBeLessThanOrEqual(g.s.settings.maxSteals + 1);
    }
  });

  it("timeouts always make progress", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { g } = setup(3 + (seed % 8), seed);
      let guard = 0;
      while (g.s.phase === "playing" && guard++ < 200) g.timeout();
      expect(g.s.phase).toBe("reveal");
    }
  });

  it("final round swap exchanges gifts and ends", () => {
    const { g } = setup(3, 3);
    const o = g.s.order;
    const pile = g.wrappedGifts();
    g.open(o[0], pile[0].id);
    g.open(o[1], pile[1].id);
    g.open(o[2], pile[2].id);
    expect(g.s.turn!.kind).toBe("final");
    expect(g.s.turn!.playerId).toBe(o[0]);
    g.steal(o[0], pile[2].id);
    expect(g.player(o[0])!.giftId).toBe(pile[2].id);
    expect(g.player(o[2])!.giftId).toBe(pile[0].id);
    expect(g.s.phase).toBe("reveal");
  });
});
