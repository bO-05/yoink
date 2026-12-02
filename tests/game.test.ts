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

function setup(n: number, seed = 1, maxSteals = 3, duels = false) {
  let t = 1_000_000;
  let idc = 0;
  const random = rng(seed);
  const deps = { now: () => (t += 10), random, id: () => `id${++idc}` };
  const g = new Game(createRoom("BCDF", deps), deps);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push(g.join({ name: `P${i}`, avatar: "fox", isBot: i > 0 }).id);
  g.s.settings.maxSteals = maxSteals;
  g.s.settings.duels = duels;
  g.start(ids[0]);
  for (const id of ids)
    g.wrap(id, {
      title: `Gift ${id}`,
      icon: "fox",
      hint: "",
      secret: id === ids[0] ? "https://example.com/secret-voucher" : undefined,
      wrap: { pattern: "dots", paper: 0, ribbon: 0 },
    });
  g.beginPlay();
  return { g, ids, random };
}

const notOwn = (g: Game, pid: string, skip: string[] = []) =>
  g.wrappedGifts().find((x) => x.broughtBy !== pid && !skip.includes(x.id))!;

describe("white elephant + showdown duel rules", () => {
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

  it("hides wrapped gift contents, bringer, and secret gift notes until reveal", () => {
    const { g, ids } = setup(4);
    const view = g.view(0);
    for (const gift of view.gifts) {
      expect(gift.title).toBeUndefined();
      expect(gift.broughtBy).toBeUndefined();
      expect((gift as unknown as { secret?: string }).secret).toBeUndefined();
    }
    for (const id of ids) expect(g.secretFor(id)).toBeNull();
  });

  it("steal gives the victim the next turn and blocks instant steal-back", () => {
    const { g } = setup(4);
    const first = g.s.turn!.playerId;
    const gift = notOwn(g, first);
    g.open(first, gift.id);
    const second = g.s.turn!.playerId;
    g.steal(second, gift.id);
    expect(g.s.turn!.playerId).toBe(first);
    expect(g.s.turn!.kind).toBe("stolen");
    expect(() => g.steal(first, gift.id)).toThrow(/take-backs/);
  });

  it("duel block keeps gift with defender and prevents immediate retry on same gift", () => {
    const { g } = setup(4, 2, 3, true);
    const first = g.s.turn!.playerId;
    const gift = notOwn(g, first);
    g.open(first, gift.id);
    const second = g.s.turn!.playerId;
    const ev = g.attemptSteal(second, gift.id);
    expect(ev[0].kind).toBe("duel");
    expect(g.s.duel).not.toBeNull();
    g.resolveDuel("defender");
    expect(g.s.duel).toBeNull();
    expect(g.gift(gift.id)!.holderId).toBe(first);
    expect(g.player(first)!.stats.blocks).toBe(1);
    expect(g.s.turn!.playerId).toBe(second);
    expect(() => g.attemptSteal(second, gift.id)).toThrow(/blocked/i);
  });

  it("freezes a gift after maxSteals", () => {
    const { g } = setup(5, 7, 2);
    const o = g.s.order;
    const g0 = notOwn(g, o[0]);
    g.open(o[0], g0.id);
    g.steal(o[1], g0.id);
    const g1 = notOwn(g, o[0]);
    g.open(o[0], g1.id);
    g.steal(o[2], g0.id);
    expect(g.gift(g0.id)!.frozen).toBe(true);
    expect(() => g.steal(o[1], g0.id)).toThrow(/frozen/);
  });

  it("refuses to let you open your own gift while others remain", () => {
    const { g } = setup(4, 11);
    const first = g.s.turn!.playerId;
    const mine = g.wrappedGifts().find((x) => x.broughtBy === first)!;
    expect(() => g.open(first, mine.id)).toThrow(/you brought/);
  });

  it("1,500 random full games WITH live duels and blocks always terminate cleanly", () => {
    for (let seed = 1; seed <= 1500; seed++) {
      const n = 3 + (seed % 14);
      const { g, ids, random } = setup(n, seed, 2 + (seed % 3), seed % 2 === 0);
      let moves = 0;
      while (g.s.phase === "playing") {
        const t = g.s.turn!;
        const p = g.player(t.playerId)!;
        const move = decide(g, p, random);
        if (move.kind === "open") g.open(p.id, move.giftId);
        else if (move.kind === "steal") {
          g.attemptSteal(p.id, move.giftId);
          if (g.s.duel) g.resolveDuel(random() < 0.65 ? "thief" : "defender");
        } else g.keep(p.id);
        if (++moves > 600) throw new Error(`no termination seed ${seed}`);
      }
      expect(g.s.phase).toBe("reveal");
      const holders = g.s.gifts.map((x) => x.holderId);
      expect(new Set(holders).size).toBe(ids.length);
      expect(g.s.gifts.every((x) => x.opened)).toBe(true);
      for (const id of ids) expect(g.player(id)!.giftId).toBeDefined();
      expect(g.s.recap).not.toBeNull();
      // Secret gift delivered ONLY to its final holder
      const secretGift = g.s.gifts.find((x) => x.secret)!;
      for (const id of ids) {
        const delivery = g.secretFor(id);
        if (id === secretGift.holderId) expect(delivery?.note).toBe("https://example.com/secret-voucher");
        else expect(delivery).toBeNull();
      }
      // Awards go to at most one player each
      const awardPlayerIds = g.s.recap!.awards.filter((a) => a.id !== "hot" && a.playerId).map((a) => a.playerId);
      expect(new Set(awardPlayerIds).size).toBe(awardPlayerIds.length);
    }
  });

  it("timeouts always make progress even during active duels", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { g } = setup(3 + (seed % 8), seed, 3, true);
      let guard = 0;
      while (g.s.phase === "playing" && guard++ < 200) g.timeout();
      expect(g.s.phase).toBe("reveal");
    }
  });

  it("final round swap exchanges gifts, ends, and crowd favorite voting works", () => {
    const { g } = setup(3, 3);
    const o = g.s.order;
    const a = notOwn(g, o[0]);
    g.open(o[0], a.id);
    const b = notOwn(g, o[1]);
    g.open(o[1], b.id);
    const c = g.wrappedGifts()[0];
    g.open(o[2], c.id);
    expect(g.s.turn!.kind).toBe("final");
    expect(g.s.turn!.playerId).toBe(o[0]);
    g.steal(o[0], c.id);
    expect(g.player(o[0])!.giftId).toBe(c.id);
    expect(g.player(o[2])!.giftId).toBe(a.id);
    expect(g.s.phase).toBe("reveal");
    g.vote("s:1", c.id);
    g.vote("s:2", c.id);
    g.vote("s:3", a.id);
    expect(g.crowdFavoriteId()).toBe(c.id);
    expect(g.view(0).gifts.find((x) => x.id === c.id)?.votes).toBe(2);
  });
});
