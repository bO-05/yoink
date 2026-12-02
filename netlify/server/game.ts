// YOINK! game engine. Server-authoritative White Elephant rules.
// Pure logic: no sockets, no storage. Time, randomness and scheduling are injected
// so the whole game can be simulated in tests.

import type {
  Award,
  BotPersona,
  FeedItem,
  Phase,
  PublicGift,
  PublicPlayer,
  PublicRoom,
  Recap,
  Settings,
  TurnInfo,
  WrapStyle,
} from "../../src/shared/types.ts";
import { clampSettings, DEFAULT_SETTINGS, LIMITS, sanitizeText, isValidWrap, PATTERNS } from "../../src/shared/rules.ts";

export interface PlayerState {
  id: string;
  token: string;
  name: string;
  avatar: string;
  color: number;
  isBot: boolean;
  persona?: BotPersona;
  connected: boolean;
  wrapped: boolean;
  order: number;
  giftId?: string;
  broughtGiftId?: string;
  stats: { steals: number; stolenFrom: number; opened: number };
  joinedAt: number;
  spectator: boolean;
  /** client-chosen join nonce, so a double-submitted join attaches to the same seat */
  nonce?: string;
}

export interface GiftState {
  id: string;
  slot: number;
  broughtBy: string;
  title: string;
  icon: string;
  hint: string;
  appraisal: string;
  wrap: WrapStyle;
  opened: boolean;
  holderId?: string;
  steals: number;
  frozen: boolean;
  trail: string[];
}

export interface RoomState {
  code: string;
  phase: Phase;
  hostId: string;
  settings: Settings;
  players: PlayerState[];
  gifts: GiftState[];
  order: string[];
  orderIdx: number;
  turn: TurnInfo | null;
  wrapDeadline: number | null;
  feed: FeedItem[];
  feedSeq: number;
  recap: Recap | null;
  startedAt: number | null;
  createdAt: number;
  updatedAt: number;
  version: number;
  round: number;
  /** quick-play room: the human is seated second so they get more decisions */
  solo?: boolean;
}

export type GameEvent =
  | { kind: "open"; actor: string; giftId: string; own: boolean }
  | { kind: "steal"; actor: string; target: string; giftId: string; frozen: boolean }
  | { kind: "swap"; actor: string; target: string; giftId: string; otherGiftId: string }
  | { kind: "keep"; actor: string }
  | { kind: "turn"; turn: TurnInfo }
  | { kind: "phase"; phase: Phase }
  | { kind: "ended" };

export class GameError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface Deps {
  now: () => number;
  random: () => number;
  id: (len?: number) => string;
}

const MAX_FEED = 80;
import { TURN_GRACE_MS } from "../../src/shared/timing.ts";
export { TURN_GRACE_MS };

export function createRoom(code: string, deps: Deps): RoomState {
  const now = deps.now();
  return {
    code,
    phase: "lobby",
    hostId: "",
    settings: { ...DEFAULT_SETTINGS },
    players: [],
    gifts: [],
    order: [],
    orderIdx: 0,
    turn: null,
    wrapDeadline: null,
    feed: [],
    feedSeq: 0,
    recap: null,
    startedAt: null,
    createdAt: now,
    updatedAt: now,
    version: 0,
    round: 1,
  };
}

export function shuffle<T>(arr: T[], random: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Game {
  s: RoomState;
  private deps: Deps;
  constructor(s: RoomState, deps: Deps) {
    this.s = s;
    this.deps = deps;
  }

  // ---------- helpers ----------
  player(id: string | undefined | null): PlayerState | undefined {
    if (!id) return undefined;
    return this.s.players.find((p) => p.id === id);
  }
  gift(id: string | undefined | null): GiftState | undefined {
    if (!id) return undefined;
    return this.s.gifts.find((g) => g.id === id);
  }
  get seated(): PlayerState[] {
    return this.s.players.filter((p) => !p.spectator);
  }
  touch() {
    this.s.version++;
    this.s.updatedAt = this.deps.now();
  }
  feed(item: Omit<FeedItem, "id" | "at">) {
    this.s.feedSeq++;
    this.s.feed.push({ ...item, id: this.s.feedSeq, at: this.deps.now() });
    if (this.s.feed.length > MAX_FEED) this.s.feed.splice(0, this.s.feed.length - MAX_FEED);
  }
  name(id?: string) {
    return this.player(id)?.name ?? "Someone";
  }

  // ---------- lobby ----------
  join(opts: { name: string; avatar: string; isBot?: boolean; persona?: BotPersona; spectator?: boolean; nonce?: string }): PlayerState {
    const name = sanitizeText(opts.name, opts.isBot ? 32 : LIMITS.name) || "Guest";
    const spectator = !!opts.spectator || this.s.phase !== "lobby";
    if (!spectator && this.seated.length >= LIMITS.maxPlayers) {
      throw new GameError("full", "This party is full (16 players max).");
    }
    const usedColors = new Set(this.seated.map((p) => p.color));
    let color = 0;
    while (usedColors.has(color) && color < 16) color++;
    const p: PlayerState = {
      id: this.deps.id(10),
      token: this.deps.id(24),
      name: this.uniqueName(name),
      avatar: opts.avatar,
      color: color % 16,
      isBot: !!opts.isBot,
      persona: opts.persona,
      connected: !opts.isBot,
      wrapped: false,
      order: -1,
      stats: { steals: 0, stolenFrom: 0, opened: 0 },
      joinedAt: this.deps.now(),
      spectator,
      nonce: opts.nonce,
    };
    this.s.players.push(p);
    if (!this.s.hostId && !p.isBot && !spectator) this.s.hostId = p.id;
    if (!spectator) this.feed({ kind: "join", text: `${p.name} joined the party`, actor: p.id });
    this.touch();
    return p;
  }

  uniqueName(name: string): string {
    const taken = new Set(this.s.players.map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; i < 99; i++) {
      const n = `${name.slice(0, LIMITS.name - 3)} ${i}`;
      if (!taken.has(n.toLowerCase())) return n;
    }
    return name;
  }

  rename(playerId: string, name: string, avatar: string) {
    const p = this.mustPlayer(playerId);
    const clean = sanitizeText(name, LIMITS.name);
    if (clean && clean.toLowerCase() !== p.name.toLowerCase()) p.name = this.uniqueName(clean);
    if (avatar) p.avatar = avatar;
    this.touch();
  }

  remove(byId: string, playerId: string) {
    this.mustHost(byId);
    const p = this.mustPlayer(playerId);
    if (p.id === this.s.hostId) throw new GameError("nope", "The host can't remove themselves.");
    if (this.s.phase !== "lobby" && !p.spectator) {
      // Mid-game a removed human is converted to autopilot instead of vanishing with a gift.
      p.connected = false;
      p.isBot = true;
      this.feed({ kind: "system", text: `${p.name} is on autopilot now` });
    } else {
      this.s.players = this.s.players.filter((x) => x.id !== playerId);
      this.feed({ kind: "leave", text: `${p.name} left` });
    }
    this.touch();
  }

  /** Human left the lobby for good (closed tab while still in lobby is handled by presence only). */
  leaveLobby(playerId: string) {
    if (this.s.phase !== "lobby") return;
    const p = this.player(playerId);
    if (!p) return;
    this.s.players = this.s.players.filter((x) => x.id !== playerId);
    if (this.s.hostId === playerId) {
      const next = this.s.players.find((x) => !x.isBot && !x.spectator);
      this.s.hostId = next?.id ?? "";
      if (next) this.feed({ kind: "system", text: `${next.name} is the host now` });
    }
    this.feed({ kind: "leave", text: `${p.name} left` });
    this.touch();
  }

  updateSettings(byId: string, settings: Partial<Settings>) {
    this.mustHost(byId);
    if (this.s.phase !== "lobby") throw new GameError("phase", "Settings are locked once the party starts.");
    this.s.settings = clampSettings({ ...this.s.settings, ...settings });
    this.touch();
  }

  start(byId: string) {
    this.mustHost(byId);
    if (this.s.phase !== "lobby") throw new GameError("phase", "Already started.");
    if (this.seated.length < LIMITS.minPlayers) {
      throw new GameError("few", `You need at least ${LIMITS.minPlayers} players. Add a bot!`);
    }
    this.s.phase = "wrapping";
    this.s.wrapDeadline = this.deps.now() + this.s.settings.wrapSeconds * 1000;
    this.feed({ kind: "system", text: "Wrapping time! Everyone bring a gift." });
    this.touch();
  }

  // ---------- wrapping ----------
  wrap(playerId: string, input: { title: string; icon: string; hint: string; wrap: WrapStyle; appraisal?: string }) {
    if (this.s.phase !== "wrapping") throw new GameError("phase", "It's not wrapping time.");
    const p = this.mustPlayer(playerId);
    if (p.spectator) throw new GameError("spectator", "Spectators don't bring gifts.");
    const title = sanitizeText(input.title, LIMITS.giftTitle);
    if (!title) throw new GameError("title", "Give your gift a name.");
    const hint = sanitizeText(input.hint, LIMITS.hint);
    const wrap = isValidWrap(input.wrap) ? input.wrap : { pattern: PATTERNS[0], paper: 0, ribbon: 0 };
    const icon = /^[a-z0-9-]{1,48}$/.test(input.icon) ? input.icon : "wrapped-gift";
    let g = this.gift(p.broughtGiftId);
    if (!g) {
      g = {
        id: this.deps.id(8),
        slot: 0,
        broughtBy: p.id,
        title,
        icon,
        hint,
        appraisal: input.appraisal ?? "",
        wrap,
        opened: false,
        steals: 0,
        frozen: false,
        trail: [],
      };
      this.s.gifts.push(g);
      p.broughtGiftId = g.id;
    } else {
      Object.assign(g, { title, icon, hint, wrap });
      if (input.appraisal !== undefined) g.appraisal = input.appraisal;
    }
    p.wrapped = true;
    this.touch();
    return g;
  }

  setAppraisal(giftId: string, appraisal: string, icon?: string) {
    const g = this.gift(giftId);
    if (!g) return;
    g.appraisal = sanitizeText(appraisal, 120);
    if (icon && !g.opened) g.icon = icon;
    this.touch();
  }

  allWrapped() {
    return this.seated.length > 0 && this.seated.every((p) => p.wrapped);
  }

  /** Begin the swap. Unwrapped stragglers must have been auto-wrapped by the caller. */
  beginPlay() {
    if (this.s.phase !== "wrapping") throw new GameError("phase", "Not in wrapping phase.");
    const seated = this.seated.filter((p) => p.wrapped);
    // Anyone who didn't wrap becomes a spectator (callers normally auto-wrap first).
    for (const p of this.seated) if (!p.wrapped) p.spectator = true;
    let order = shuffle(seated, this.deps.random).map((p) => p.id);
    if (this.s.solo) {
      const human = order.find((id) => !this.player(id)!.isBot);
      if (human && order.length > 2) {
        order = order.filter((id) => id !== human);
        order.splice(1, 0, human);
      }
    }
    order.forEach((id, i) => {
      const p = this.player(id)!;
      p.order = i;
      p.giftId = undefined;
      p.stats = { steals: 0, stolenFrom: 0, opened: 0 };
    });
    const slots = shuffle(
      this.s.gifts.map((_, i) => i),
      this.deps.random,
    );
    this.s.gifts.forEach((g, i) => {
      g.slot = slots[i];
      g.opened = false;
      g.holderId = undefined;
      g.steals = 0;
      g.frozen = false;
      g.trail = [];
    });
    this.s.gifts.sort((a, b) => a.slot - b.slot);
    this.s.order = order;
    this.s.orderIdx = 0;
    this.s.phase = "playing";
    this.s.wrapDeadline = null;
    this.s.startedAt = this.deps.now();
    this.feed({ kind: "system", text: `Let the yoinking begin! ${this.name(order[0])} goes first.` });
    this.setTurn({ playerId: order[0], kind: "normal" });
  }

  // ---------- turns ----------
  private setTurn(t: { playerId: string; kind: TurnInfo["kind"]; noStealBack?: string }) {
    const n = (this.s.turn?.n ?? 0) + 1;
    const p = this.player(t.playerId);
    const secs = this.s.settings.turnSeconds;
    // TURN_GRACE_MS covers the unwrap / yoink animation everyone is watching.
    let deadline: number | null = secs > 0 ? this.deps.now() + TURN_GRACE_MS + secs * 1000 : null;
    // An absent human gets a short fuse so the party never stalls.
    if (p && !p.isBot && !p.connected) deadline = this.deps.now() + TURN_GRACE_MS + 9000;
    this.s.turn = { playerId: t.playerId, kind: t.kind, noStealBack: t.noStealBack, deadline, n };
    this.touch();
  }

  canSteal(playerId: string, g: GiftState): string | null {
    const t = this.s.turn;
    if (!t || t.playerId !== playerId) return "Not your turn.";
    if (!g.opened) return "That gift is still wrapped.";
    if (g.frozen) return `That gift is frozen after ${this.s.settings.maxSteals} yoinks.`;
    if (g.holderId === playerId) return "You already have that one.";
    if (t.noStealBack === g.id) return "No instant take-backs!";
    return null;
  }

  stealable(playerId: string): GiftState[] {
    return this.s.gifts.filter((g) => this.canSteal(playerId, g) === null);
  }
  wrappedGifts(): GiftState[] {
    return this.s.gifts.filter((g) => !g.opened);
  }

  open(playerId: string, giftId: string): GameEvent[] {
    this.mustTurn(playerId);
    const t = this.s.turn!;
    if (t.kind === "final") throw new GameError("final", "Last chance round: swap or keep.");
    const g = this.gift(giftId);
    if (!g) throw new GameError("gift", "No such gift.");
    if (g.opened) throw new GameError("opened", "That one's already open.");
    const p = this.player(playerId)!;
    if (g.broughtBy === p.id && this.wrappedGifts().some((x) => x.broughtBy !== p.id)) {
      throw new GameError("own", "That's the gift you brought! Pick another one.");
    }
    g.opened = true;
    g.holderId = p.id;
    g.trail.push(p.id);
    p.giftId = g.id;
    p.stats.opened++;
    const own = g.broughtBy === p.id;
    this.feed({ kind: "open", text: `${p.name} unwrapped ${g.title}`, actor: p.id, giftId: g.id });
    const events: GameEvent[] = [{ kind: "open", actor: p.id, giftId: g.id, own }];
    events.push(...this.advance());
    return events;
  }

  steal(playerId: string, giftId: string): GameEvent[] {
    this.mustTurn(playerId);
    const t = this.s.turn!;
    const g = this.gift(giftId);
    if (!g) throw new GameError("gift", "No such gift.");
    const why = this.canSteal(playerId, g);
    if (why) throw new GameError("steal", why);
    const p = this.player(playerId)!;
    const victim = this.player(g.holderId)!;
    if (t.kind === "final") {
      const mine = this.gift(p.giftId)!;
      g.holderId = p.id;
      g.steals++;
      g.trail.push(p.id);
      mine.holderId = victim.id;
      mine.trail.push(victim.id);
      p.giftId = g.id;
      victim.giftId = mine.id;
      p.stats.steals++;
      victim.stats.stolenFrom++;
      this.feed({
        kind: "swap",
        text: `${p.name} swapped ${mine.title} for ${victim.name}'s ${g.title}`,
        actor: p.id,
        target: victim.id,
        giftId: g.id,
      });
      const ev: GameEvent[] = [{ kind: "swap", actor: p.id, target: victim.id, giftId: g.id, otherGiftId: mine.id }];
      ev.push(...this.end());
      return ev;
    }
    g.holderId = p.id;
    g.steals++;
    g.trail.push(p.id);
    p.giftId = g.id;
    victim.giftId = undefined;
    p.stats.steals++;
    victim.stats.stolenFrom++;
    const frozen = g.steals >= this.s.settings.maxSteals;
    if (frozen) g.frozen = true;
    this.feed({
      kind: "steal",
      text: `${p.name} yoinked ${g.title} from ${victim.name}`,
      actor: p.id,
      target: victim.id,
      giftId: g.id,
    });
    if (frozen) this.feed({ kind: "frozen", text: `${g.title} is frozen. ${p.name} keeps it for good.`, actor: p.id, giftId: g.id });
    this.setTurn({ playerId: victim.id, kind: "stolen", noStealBack: g.id });
    return [
      { kind: "steal", actor: p.id, target: victim.id, giftId: g.id, frozen },
      { kind: "turn", turn: this.s.turn! },
    ];
  }

  keep(playerId: string): GameEvent[] {
    this.mustTurn(playerId);
    if (this.s.turn!.kind !== "final") throw new GameError("keep", "You can only keep in the last-chance round.");
    this.feed({ kind: "keep", text: `${this.name(playerId)} kept their gift`, actor: playerId });
    return [{ kind: "keep", actor: playerId }, ...this.end()];
  }

  /** Called when the turn deadline passes. Plays a sensible move for the player. */
  timeout(): GameEvent[] {
    const t = this.s.turn;
    if (!t || this.s.phase !== "playing") return [];
    const p = this.player(t.playerId);
    this.feed({ kind: "timeout", text: `${p?.name ?? "Someone"} ran out of time`, actor: t.playerId });
    if (t.kind === "final") return this.keep(t.playerId);
    const all = this.wrappedGifts();
    const notMine = all.filter((g) => g.broughtBy !== t.playerId);
    const pile = notMine.length ? notMine : all;
    const pick = pile[Math.floor(this.deps.random() * pile.length)];
    return this.open(t.playerId, pick.id);
  }

  private advance(): GameEvent[] {
    this.s.orderIdx++;
    if (this.s.orderIdx < this.s.order.length) {
      this.setTurn({ playerId: this.s.order[this.s.orderIdx], kind: "normal" });
      return [{ kind: "turn", turn: this.s.turn! }];
    }
    // Everyone has a gift. Player #1 gets the last-chance swap, if anything is swappable.
    const first = this.s.order[0];
    const swappable = this.s.gifts.some((g) => g.opened && !g.frozen && g.holderId !== first);
    const firstGift = this.gift(this.player(first)?.giftId);
    if (this.s.order.length > 1 && swappable && firstGift && !firstGift.frozen) {
      this.feed({ kind: "system", text: `Last chance! ${this.name(first)} may swap with anyone.` });
      this.setTurn({ playerId: first, kind: "final" });
      return [{ kind: "turn", turn: this.s.turn! }];
    }
    return this.end();
  }

  private end(): GameEvent[] {
    this.s.turn = null;
    this.s.phase = "reveal";
    this.s.recap = this.buildRecap("");
    this.feed({ kind: "system", text: "That's a wrap! Time for the big reveal." });
    this.touch();
    return [{ kind: "ended" }, { kind: "phase", phase: "reveal" }];
  }

  playAgain(byId: string) {
    this.mustHost(byId);
    if (this.s.phase !== "reveal") throw new GameError("phase", "Finish this round first.");
    this.s.phase = "lobby";
    this.s.gifts = [];
    this.s.order = [];
    this.s.orderIdx = 0;
    this.s.turn = null;
    this.s.recap = null;
    this.s.startedAt = null;
    this.s.round++;
    for (const p of this.s.players) {
      p.wrapped = false;
      p.giftId = undefined;
      p.broughtGiftId = undefined;
      p.order = -1;
      p.stats = { steals: 0, stolenFrom: 0, opened: 0 };
      if (p.spectator && this.seated.length < LIMITS.maxPlayers) p.spectator = false;
    }
    // humans who left are gone
    this.s.players = this.s.players.filter((p) => p.isBot || p.connected || p.id === this.s.hostId);
    this.feed({ kind: "system", text: `Round ${this.s.round}! Same party, new gifts.` });
    this.touch();
  }

  // ---------- recap ----------
  buildRecap(story: string): Recap {
    const players = this.seated;
    const gifts = this.s.gifts;
    const awards: Award[] = [];
    const awarded = new Set<string>();
    const by = <T>(arr: T[], f: (x: T) => number) => arr.slice().sort((a, b) => f(b) - f(a))[0];
    const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
    const give = (a: Award) => {
      if (a.playerId && awarded.has(a.playerId)) return;
      if (a.playerId) awarded.add(a.playerId);
      awards.push(a);
    };
    const mostStolen = by(gifts, (g) => g.steals);
    if (mostStolen && mostStolen.steals >= 2)
      awards.push({
        id: "hot",
        title: "Hottest Gift",
        icon: mostStolen.icon,
        giftId: mostStolen.id,
        blurb: `${mostStolen.title} changed hands ${times(mostStolen.steals)} and ended up with ${this.name(mostStolen.holderId)}.`,
      });
    const thief = by(players, (p) => p.stats.steals);
    if (thief && thief.stats.steals >= 2)
      give({
        id: "thief",
        title: "Master Yoinker",
        icon: "ninja",
        playerId: thief.id,
        blurb: `${thief.name} stole ${times(thief.stats.steals)}. No regrets.`,
      });
    const victim = by(
      players.filter((p) => !awarded.has(p.id)),
      (p) => p.stats.stolenFrom,
    );
    if (victim && victim.stats.stolenFrom >= 2)
      give({
        id: "victim",
        title: "Robbed Blind",
        icon: "see-no-evil-monkey",
        playerId: victim.id,
        blurb: `${victim.name} got robbed ${times(victim.stats.stolenFrom)}. Thoughts and prayers.`,
      });
    const saints = players.filter((p) => p.stats.steals === 0 && !awarded.has(p.id));
    const saint = saints.find((p) => !p.isBot) ?? saints[0];
    if (saint)
      give({
        id: "saint",
        title: "Pure of Heart",
        icon: "sparkles",
        playerId: saint.id,
        blurb: `${saint.name} never stole a thing. Santa noticed.`,
      });
    const frozenHolder = players.find((p) => !awarded.has(p.id) && this.gift(p.giftId)?.frozen);
    if (frozenHolder)
      give({
        id: "ice",
        title: "Ice Cold",
        icon: "ice",
        playerId: frozenHolder.id,
        blurb: `${frozenHolder.name} froze ${this.gift(frozenHolder.giftId)!.title} and kept it for good.`,
      });
    const boomerang = gifts.find((g) => g.holderId === g.broughtBy && !awarded.has(g.broughtBy));
    if (boomerang)
      give({
        id: "boomerang",
        title: "Boomerang",
        icon: "wrapped-gift",
        giftId: boomerang.id,
        playerId: boomerang.broughtBy,
        blurb: `${this.name(boomerang.broughtBy)} went home with the gift they brought. Iconic.`,
      });
    const totalSteals = players.reduce((a, p) => a + p.stats.steals, 0);
    return {
      code: this.s.code,
      endedAt: this.deps.now(),
      story,
      awards,
      players: this.publicPlayers(),
      gifts: this.s.gifts.map((g) => this.publicGift(g, true)),
      totalSteals,
      durationMs: this.deps.now() - (this.s.startedAt ?? this.deps.now()),
      aiPowered: false,
    };
  }

  // ---------- views ----------
  publicGift(g: GiftState, reveal = this.s.phase === "reveal"): PublicGift {
    const pub: PublicGift = {
      id: g.id,
      slot: g.slot,
      wrap: g.wrap,
      hint: g.hint,
      opened: g.opened,
      steals: g.steals,
      frozen: g.frozen,
    };
    if (g.opened) {
      pub.title = g.title;
      pub.icon = g.icon;
      pub.appraisal = g.appraisal;
      pub.holderId = g.holderId;
      pub.trail = g.trail;
    }
    if (reveal) {
      pub.broughtBy = g.broughtBy;
      pub.title = g.title;
      pub.icon = g.icon;
      pub.appraisal = g.appraisal;
    }
    return pub;
  }

  publicPlayers(): PublicPlayer[] {
    return this.s.players
      .filter((p) => !p.spectator)
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        isBot: p.isBot,
        isHost: p.id === this.s.hostId,
        connected: p.isBot ? true : p.connected,
        wrapped: p.wrapped,
        order: p.order,
        giftId: p.giftId,
        stats: { ...p.stats },
      }))
      .sort((a, b) => (a.order === b.order ? 0 : a.order - b.order));
  }

  view(serverNow: number): PublicRoom {
    const s = this.s;
    return {
      code: s.code,
      phase: s.phase,
      hostId: s.hostId,
      settings: s.settings,
      players: this.publicPlayers(),
      gifts: s.phase === "wrapping" ? [] : s.gifts.map((g) => this.publicGift(g)),
      turn: s.turn,
      wrapDeadline: s.wrapDeadline,
      feed: s.feed.slice(-40),
      recap: s.recap,
      startedAt: s.startedAt,
      version: s.version,
      serverNow,
    };
  }

  // ---------- guards ----------
  mustPlayer(id: string): PlayerState {
    const p = this.player(id);
    if (!p) throw new GameError("player", "You're not in this party.");
    return p;
  }
  mustHost(id: string) {
    if (id !== this.s.hostId) throw new GameError("host", "Only the host can do that.");
  }
  mustTurn(id: string) {
    if (this.s.phase !== "playing" || !this.s.turn) throw new GameError("phase", "The swap isn't running.");
    if (this.s.turn.playerId !== id) throw new GameError("turn", "Hold your reindeer, it's not your turn.");
  }
}
