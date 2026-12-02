// Room hub: owns live rooms in this server instance, their sockets, 20Hz duel physics,
// live cursors, snowballs, timers and bot brains.
// Snapshotted to Netlify Blobs so every party survives deploys and scale-to-zero.

import { randomBytes, randomInt } from "node:crypto";
import type { ClientMsg, InstanceInfo, ServerMsg, ServerStats } from "../../src/shared/types.ts";
import {
  BOT_PERSONAS,
  ELF_APPRAISALS_GENERIC,
  GIFT_ICONS,
  PLAYER_AVATARS,
  REACTIONS,
  SURPRISE_GIFTS,
} from "../../src/shared/content.ts";
import {
  CODE_ALPHABET,
  CODE_RE,
  LIMITS,
  PAPER_COLORS,
  PATTERNS,
  RIBBON_COLORS,
  sanitizeText,
} from "../../src/shared/rules.ts";
import { ICON_SLUGS, suggestIcons } from "../../src/shared/icons.ts";
import {
  createRoom,
  Game,
  GameError,
  type GameEvent,
  type PlayerState,
  type RoomState,
  TURN_GRACE_MS,
} from "./game.ts";
import { botDuelPullChance, decide, line } from "./bots.ts";
import { aiAvailable, appraise, tellStory } from "./ai.ts";
import { deleteRoom, loadRoom, saveRecap, saveRoom } from "./store.ts";

export interface SocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readonly readyState: number;
}

interface Conn {
  id: string;
  ip: string;
  ws: SocketLike;
  playerId: string | null;
  room: Hub | null;
  bucket: number;
  bucketAt: number;
  lastCursorAt: number;
  lastTugAt: number;
  lastSnowAt: number;
  closed: boolean;
}

const ALPH = "abcdefghijkmnpqrstuvwxyz23456789";
export function makeId(len = 10): string {
  const bytes = randomBytes(len);
  let s = "";
  for (let i = 0; i < len; i++) s += ALPH[bytes[i] % ALPH.length];
  return s;
}

export const instance: InstanceInfo = {
  id: makeId(6),
  region: process.env.NETLIFY_SERVER_REGION || "local",
  bootedAt: Date.now(),
  deployId: process.env.DEPLOY_ID || null,
};

// 60-slot 1-second ring buffer for messages/min (O(1) memory & CPU, zero leaks).
const msgRing = new Uint32Array(60);
let msgRingSec = Math.floor(Date.now() / 1000);
function recordMsg() {
  const sec = Math.floor(Date.now() / 1000);
  if (sec > msgRingSec) {
    const gap = Math.min(60, sec - msgRingSec);
    for (let i = 1; i <= gap; i++) msgRing[(msgRingSec + i) % 60] = 0;
    msgRingSec = sec;
  }
  msgRing[sec % 60]++;
}
function messagesPerMin(): number {
  const sec = Math.floor(Date.now() / 1000);
  const gap = sec - msgRingSec;
  if (gap >= 60) return 0;
  let sum = 0;
  for (let i = 0; i < 60 - gap; i++) sum += msgRing[(msgRingSec - i + 60) % 60];
  return sum;
}

export const counters = {
  giftsUnwrapped: 0,
  giftsYoinked: 0,
  duelsBlocked: 0,
  restoredRooms: 0,
};

// Background work registry so onShutdown (and waitUntil) never truncates a Blob write or AI recap.
const pendingWork = new Set<Promise<unknown>>();
let registerWaitUntil: ((p: Promise<unknown>) => void) | null = null;
export function setWaitUntilBridge(fn: (p: Promise<unknown>) => void) {
  registerWaitUntil = fn;
}
export function trackWork<T>(p: Promise<T>): Promise<T> {
  pendingWork.add(p);
  p.finally(() => pendingWork.delete(p));
  try {
    registerWaitUntil?.(p);
  } catch {
    /* ignore outside request scope */
  }
  return p;
}
export async function awaitPendingWork(timeoutMs = 5000) {
  if (pendingWork.size === 0) return;
  await Promise.race([
    Promise.allSettled([...pendingWork]),
    new Promise((r) => setTimeout(r, timeoutMs)),
  ]);
}

const deps = { now: () => Date.now(), random: () => Math.random(), id: makeId };
const rooms = new Map<string, Hub>();
const loading = new Map<string, Promise<Hub | null>>();
const REACTION_SET = new Set(REACTIONS);
const SURPRISE_TITLES = new Map(SURPRISE_GIFTS.map((g) => [g.title.toLowerCase(), g]));

const randomWrap = () => ({
  pattern: PATTERNS[randomInt(PATTERNS.length)],
  paper: randomInt(PAPER_COLORS.length),
  ribbon: randomInt(RIBBON_COLORS.length),
});

export class Hub {
  game: Game;
  conns = new Set<Conn>();
  private turnTimer: NodeJS.Timeout | null = null;
  private phaseTimer: NodeJS.Timeout | null = null;
  private duelTimer: NodeJS.Timeout | null = null;
  private botTimers = new Set<NodeJS.Timeout>();
  private saveTimer: NodeJS.Timeout | null = null;
  private broadcastQueued = false;
  private disconnectTimers = new Map<string, NodeJS.Timeout>();
  private scheduledTurn = -1;
  private storyFor = -1;
  private usedLines = new Set<string>();
  private appraiseCounts = new Map<string, number>();
  thinkingBots = 0;
  lastActivity = Date.now();

  constructor(state: RoomState) {
    this.game = new Game(state, deps);
  }

  get code() {
    return this.game.s.code;
  }

  get crowdCount(): number {
    let n = 0;
    for (const c of this.conns) {
      const p = this.game.player(c.playerId);
      if (!p || p.spectator) n++;
    }
    return n;
  }

  // ---------- connections ----------
  attach(conn: Conn, msg: Extract<ClientMsg, { t: "hello" }>) {
    const g = this.game;
    let player: PlayerState | undefined;
    if (msg.playerId && msg.token) {
      const p = g.player(msg.playerId);
      if (p && p.token === msg.token) player = p;
    }
    const nonce =
      typeof msg.nonce === "string" && /^[a-z0-9-]{8,40}$/i.test(msg.nonce) ? msg.nonce : undefined;
    if (!player && nonce && !msg.spectate) {
      player = g.s.players.find((p) => p.nonce === nonce && !p.isBot);
      if (player) player.nonce = undefined; // single-use nonce
    }
    if (!player && !msg.spectate && msg.name) {
      const avatar = PLAYER_AVATARS.includes(msg.avatar ?? "")
        ? msg.avatar!
        : PLAYER_AVATARS[randomInt(PLAYER_AVATARS.length)];
      player = g.join({ name: msg.name, avatar, nonce });
    }
    conn.playerId = player?.id ?? null;
    conn.room = this;
    this.conns.add(conn);
    if (player) {
      const t = this.disconnectTimers.get(player.id);
      if (t) clearTimeout(t);
      this.disconnectTimers.delete(player.id);
      if (!player.connected && !player.isBot) {
        player.connected = true;
        g.touch();
      }
      if (!g.s.hostId && !player.spectator) g.s.hostId = player.id;
    }
    const mine = player ? g.gift(player.broughtGiftId) : undefined;
    const voterKey = player ? `p:${player.id}` : `s:${conn.id}`;
    this.send(conn, {
      t: "welcome",
      you: {
        playerId: player?.id ?? null,
        token: player?.token ?? null,
        spectator: !player || player.spectator,
        myGiftId: mine?.id ?? null,
        myWrap: mine
          ? { title: mine.title, icon: mine.icon, hint: mine.hint, wrap: mine.wrap, secret: mine.secret }
          : null,
        myVote: g.s.votes[voterKey] ?? null,
        wonSecret: g.secretFor(player?.id),
      },
      room: g.view(Date.now(), this.crowdCount),
      instance,
    });
    this.changed();
  }

  detach(conn: Conn) {
    this.conns.delete(conn);
    const id = conn.playerId;
    if (!id) {
      // Spectator left: update crowd count
      this.changed();
      return;
    }
    const stillHere = [...this.conns].some((c) => c.playerId === id);
    if (stillHere) return;
    const p = this.game.player(id);
    if (!p || p.isBot) return;
    p.connected = false;
    this.game.touch();
    const t = setTimeout(() => {
      this.disconnectTimers.delete(id);
      const still = this.game.player(id);
      if (!still || still.connected) return;
      if (this.game.s.phase === "lobby") this.game.leaveLobby(id);
      else if (this.game.s.hostId === id) {
        const next = this.game.s.players.find((x) => !x.isBot && x.connected && !x.spectator);
        if (next) {
          this.game.s.hostId = next.id;
          this.game.feed({ kind: "system", text: `${next.name} is the host now` });
          this.game.touch();
        }
      }
      this.changed();
    }, 30_000);
    this.disconnectTimers.set(id, t);
    this.changed();
  }

  send(conn: Conn, msg: ServerMsg) {
    if (conn.closed || conn.ws.readyState !== 1) return;
    try {
      conn.ws.send(JSON.stringify(msg));
    } catch {
      /* socket went away */
    }
  }

  broadcast(msg: ServerMsg, except?: Conn) {
    const data = JSON.stringify(msg);
    for (const c of this.conns) {
      if (c === except || c.closed || c.ws.readyState !== 1) continue;
      try {
        c.ws.send(data);
      } catch {
        /* ignore */
      }
    }
  }

  changed() {
    this.lastActivity = Date.now();
    if (!this.broadcastQueued) {
      this.broadcastQueued = true;
      queueMicrotask(() => {
        this.broadcastQueued = false;
        const view = this.game.view(Date.now(), this.crowdCount);
        for (const c of this.conns) {
          const p = this.game.player(c.playerId);
          this.send(c, {
            t: "state",
            room: view,
            myGiftId: p?.broughtGiftId ?? null,
            wonSecret: this.game.secretFor(p?.id),
          });
        }
      });
    }
    this.scheduleSave();
    this.arm();
  }

  private scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void trackWork(saveRoom(this.game.s));
    }, 800);
  }

  async flush() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    await saveRoom(this.game.s);
  }

  // ---------- clocks, 20Hz duels & bots ----------
  private arm() {
    const s = this.game.s;
    if (s.phase === "wrapping") {
      if (!this.phaseTimer) {
        for (const p of this.game.seated) if (p.isBot && !p.wrapped) this.botWrap(p, false);
        const due = Math.max(0, (s.wrapDeadline ?? Date.now()) - Date.now());
        this.phaseTimer = setTimeout(() => {
          this.phaseTimer = null;
          this.beginPlay(true);
        }, due);
      }
      return;
    }
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    if (s.phase === "playing" && s.duel) {
      if (!this.duelTimer) this.startDuelLoop();
      return;
    }
    if (this.duelTimer && !s.duel) {
      clearInterval(this.duelTimer);
      this.duelTimer = null;
    }
    if (s.phase === "playing" && s.turn) {
      if (this.scheduledTurn === s.turn.n) return;
      this.scheduledTurn = s.turn.n;
      if (this.turnTimer) clearTimeout(this.turnTimer);
      this.turnTimer = null;
      if (s.turn.deadline) {
        const n = s.turn.n;
        this.turnTimer = setTimeout(
          () => {
            if (this.game.s.turn?.n !== n || this.game.s.duel) return;
            this.apply(() => this.game.timeout());
          },
          Math.max(0, s.turn.deadline - Date.now()),
        );
      }
      const p = this.game.player(s.turn.playerId);
      if (p?.isBot) this.botTurn(p, s.turn.n);
      return;
    }
    if (s.phase === "reveal" && this.storyFor !== s.round) {
      this.storyFor = s.round;
      void trackWork(this.writeStory());
    }
  }

  private startDuelLoop() {
    if (this.duelTimer) clearInterval(this.duelTimer);
    this.duelTimer = setInterval(() => {
      const duel = this.game.s.duel;
      if (!duel || this.game.s.phase !== "playing") {
        if (this.duelTimer) clearInterval(this.duelTimer);
        this.duelTimer = null;
        return;
      }
      const thief = this.game.player(duel.thiefId);
      const defender = this.game.player(duel.defenderId);
      // Bots pull live at 20Hz inside the server physics loop!
      if (thief?.isBot && Math.random() < botDuelPullChance(thief, true)) {
        duel.thiefTaps++;
        duel.pos -= 0.105 + Math.random() * 0.04;
      }
      if (defender?.isBot && Math.random() < botDuelPullChance(defender, false)) {
        duel.defenderTaps++;
        duel.pos += 0.1 + Math.random() * 0.04;
      }
      // Subtle spring damping toward center so it feels elastic
      duel.pos *= 0.992;
      duel.pos = Math.max(-1, Math.min(1, duel.pos));

      if (duel.pos <= -1 || duel.pos >= 1 || Date.now() >= duel.endsAt) {
        clearInterval(this.duelTimer!);
        this.duelTimer = null;
        const winner: "thief" | "defender" = duel.pos <= 0 ? "thief" : "defender";
        this.apply(() => this.game.resolveDuel(winner));
        return;
      }
      this.broadcast({ t: "duel", duel });
    }, 50);
  }

  private later(ms: number, fn: () => void) {
    const t = setTimeout(() => {
      this.botTimers.delete(t);
      fn();
    }, ms);
    this.botTimers.add(t);
  }

  private botWrap(p: PlayerState, hurry: boolean) {
    const taken = new Set(this.game.s.gifts.map((g) => g.title.toLowerCase()));
    const pool = SURPRISE_GIFTS.filter((g) => !taken.has(g.title.toLowerCase()));
    const idea = pool[randomInt(pool.length)] ?? SURPRISE_GIFTS[0];
    const delay = hurry ? 350 + randomInt(750) : 1400 + randomInt(5500);
    this.later(delay, () => {
      if (this.game.s.phase !== "wrapping" || p.wrapped) return;
      this.game.wrap(p.id, { ...idea, wrap: randomWrap() });
      this.afterWrap();
    });
  }

  private afterWrap() {
    // In solo mode, the moment the human wraps, hurry remaining bots so the judge enters play fast!
    if (this.game.s.solo && this.game.s.phase === "wrapping") {
      const humansDone = this.game.seated.filter((p) => !p.isBot).every((p) => p.wrapped);
      if (humansDone) {
        for (const p of this.game.seated) if (p.isBot && !p.wrapped) this.botWrap(p, true);
      }
    }
    if (this.game.allWrapped() && this.game.s.phase === "wrapping") {
      this.game.s.wrapDeadline = Math.min(this.game.s.wrapDeadline ?? Infinity, Date.now() + 2000);
      if (this.phaseTimer) clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
      this.game.feed({ kind: "system", text: "Every gift is under the tree!" });
      this.game.touch();
    }
    this.changed();
  }

  beginPlay(auto: boolean) {
    const g = this.game;
    if (g.s.phase !== "wrapping") return;
    for (const p of g.seated) {
      if (p.wrapped) continue;
      const taken = new Set(g.s.gifts.map((x) => x.title.toLowerCase()));
      const idea = SURPRISE_GIFTS.find((x) => !taken.has(x.title.toLowerCase())) ?? SURPRISE_GIFTS[0];
      g.wrap(p.id, { ...idea, wrap: randomWrap() });
      if (auto) g.feed({ kind: "system", text: `The elves wrapped a surprise for ${p.name}` });
    }
    g.beginPlay();
    this.changed();
  }

  private botTurn(p: PlayerState, n: number) {
    this.thinkingBots++;
    const move = decide(this.game, p, Math.random);
    const think = 850 + randomInt(1250);
    // Stream smooth live cursor glances so the tabletop feels visibly alive!
    move.glance.forEach((giftId, i) => {
      const delay = TURN_GRACE_MS - 700 + think * (i / Math.max(1, move.glance.length));
      this.later(Math.max(250, delay), () => {
        if (this.game.s.turn?.n !== n || this.game.s.duel) return;
        this.broadcast({ t: "eye", playerId: p.id, giftId });
        this.broadcast({
          t: "cursor",
          playerId: p.id,
          x: 0.16 + ((giftId.charCodeAt(0) * 19 + i * 29) % 68) / 100,
          y: 0.25 + ((giftId.charCodeAt(1) * 17 + i * 23) % 52) / 100,
        });
      });
    });
    this.later(TURN_GRACE_MS + think + 250, () => {
      this.thinkingBots = Math.max(0, this.thinkingBots - 1);
      if (this.game.s.turn?.n !== n || this.game.s.phase !== "playing" || this.game.s.duel) return;
      this.broadcast({ t: "eye", playerId: p.id, giftId: null });
      this.apply(() => {
        if (move.kind === "open") return this.game.open(p.id, move.giftId);
        if (move.kind === "steal") return this.game.attemptSteal(p.id, move.giftId);
        return this.game.keep(p.id);
      });
    });
  }

  apply(fn: () => GameEvent[]): GameEvent[] {
    const events = fn();
    const g = this.game;
    for (const e of events) {
      if (e.kind === "open") {
        counters.giftsUnwrapped++;
        const actor = g.player(e.actor);
        const gift = g.gift(e.giftId)!;
        const say = actor?.isBot
          ? line(actor.persona, "open", { gift: gift.title }, Math.random, this.usedLines, gift.aiReactions)
          : undefined;
        for (const c of this.conns) {
          const own = e.own && c.playerId === e.actor;
          this.send(c, { t: "fx", kind: own ? "own" : "open", actor: e.actor, giftId: e.giftId, line: say });
        }
        if (say) g.feed({ kind: "say", text: say, actor: e.actor });
      } else if (e.kind === "steal") {
        counters.giftsYoinked++;
        const actor = g.player(e.actor);
        const victim = g.player(e.target);
        const gift = g.gift(e.giftId)!;
        const say = actor?.isBot
          ? line(
              actor.persona,
              "steal",
              { gift: gift.title, victim: victim?.name ?? "" },
              Math.random,
              this.usedLines,
              gift.aiReactions,
            )
          : undefined;
        this.broadcast({ t: "fx", kind: "steal", actor: e.actor, target: e.target, giftId: e.giftId, line: say });
        if (say) g.feed({ kind: "say", text: say, actor: e.actor });
        if (victim?.isBot) {
          const reply = line(
            victim.persona,
            "stolen",
            { thief: actor?.name ?? "", gift: gift.title },
            Math.random,
            this.usedLines,
          );
          if (reply)
            this.later(1200, () => {
              g.feed({ kind: "say", text: reply, actor: victim.id });
              g.touch();
              this.changed();
            });
        }
        if (e.frozen) {
          this.later(1500, () => this.broadcast({ t: "fx", kind: "frozen", actor: e.actor, giftId: e.giftId }));
          if (actor?.isBot) {
            const fz = line(actor.persona, "frozen", { gift: gift.title }, Math.random, this.usedLines);
            if (fz) g.feed({ kind: "say", text: fz, actor: e.actor });
          }
        }
      } else if (e.kind === "block") {
        counters.duelsBlocked++;
        const defender = g.player(e.actor);
        const thief = g.player(e.target);
        const gift = g.gift(e.giftId)!;
        const blockPool = [
          `Not today, ${thief?.name ?? "pal"}! ${gift.title} stays right here.`,
          `Hands off ${gift.title}! Better luck next turn.`,
          `Nice try, ${thief?.name ?? "friend"}. Iron grip.`,
          `You'll have to pull harder than that!`,
          `Defended! ${gift.title} isn't going anywhere.`,
          `Sorry ${thief?.name ?? "there"}, I've been training for this.`,
        ];
        const fresh = blockPool.filter((l) => !this.usedLines.has(l));
        const say = defender?.isBot
          ? (fresh.length ? fresh : blockPool)[randomInt((fresh.length ? fresh : blockPool).length)]
          : undefined;
        if (say) this.usedLines.add(say);
        this.broadcast({ t: "fx", kind: "block", actor: e.actor, target: e.target, giftId: e.giftId, line: say });
        if (say) g.feed({ kind: "say", text: say, actor: e.actor });
      } else if (e.kind === "swap") {
        counters.giftsYoinked++;
        this.broadcast({ t: "fx", kind: "swap", actor: e.actor, target: e.target, giftId: e.giftId });
      }
    }
    this.changed();
    return events;
  }

  private async writeStory() {
    const g = this.game;
    const round = g.s.round;
    const recap = g.s.recap;
    if (!recap) return;
    const name = (id?: string) => g.player(id)?.name ?? "someone";
    const facts = [
      `Players: ${g.seated.map((p) => `${p.name}${p.isBot ? " (bot)" : ""}`).join(", ")}.`,
      ...g.s.gifts.map(
        (x) =>
          `Gift "${x.title}" (${x.rarity}) brought by ${name(x.broughtBy)}, yoinked ${x.steals} times, path: ${x.trail.map(name).join(" -> ")}, ended with ${name(x.holderId)}${x.frozen ? " (frozen)" : ""}.`,
      ),
      `Total yoinks: ${recap.totalSteals}, blocked tug-of-war duels: ${recap.totalBlocks}.`,
      ...recap.awards.map((a) => `Award ${a.title}: ${a.blurb}`),
    ].join("\n");
    const ai = await tellStory(facts);
    if (g.s.round !== round || !g.s.recap) return;
    g.s.recap.story = ai ?? fallbackStory(g);
    g.s.recap.aiPowered = !!ai;
    g.touch();
    this.changed();
    await saveRecap(g.s.recap, round);
  }

  // ---------- messages ----------
  handle(conn: Conn, msg: ClientMsg) {
    const g = this.game;
    const me = conn.playerId;
    const now = Date.now();
    try {
      switch (msg.t) {
        case "rename":
          if (!me) return;
          g.rename(me, msg.name, PLAYER_AVATARS.includes(msg.avatar) ? msg.avatar : "");
          break;
        case "settings":
          if (!me) return;
          g.updateSettings(me, msg.settings);
          break;
        case "addBot": {
          if (!me) return;
          g.mustHost(me);
          if (g.s.phase !== "lobby") throw new GameError("phase", "Bots can only join in the lobby.");
          const used = new Set(g.s.players.filter((p) => p.persona).map((p) => p.persona!.id));
          const free = BOT_PERSONAS.filter((b) => !used.has(b.id));
          if (free.length === 0) throw new GameError("bots", "All the bots are already here!");
          const persona = free[randomInt(free.length)];
          g.join({ name: persona.name, avatar: persona.avatar, isBot: true, persona });
          break;
        }
        case "kick":
          if (!me) return;
          g.remove(me, msg.playerId);
          break;
        case "start":
          if (!me) return;
          g.start(me);
          break;
        case "wrap": {
          if (!me) return;
          const title = sanitizeText(msg.title, LIMITS.giftTitle);
          const known = SURPRISE_TITLES.get(title.toLowerCase());
          let icon = msg.icon;
          if (!ICON_SLUGS.has(icon)) icon = known?.icon ?? suggestIcons(title, 1)[0] ?? "wrapped-gift";
          const gift = g.wrap(me, {
            title,
            icon,
            hint: msg.hint,
            secret: msg.secret,
            wrap: msg.wrap,
            appraisal: known?.appraisal ?? ELF_APPRAISALS_GENERIC[randomInt(ELF_APPRAISALS_GENERIC.length)],
          });
          // Cap AI appraisals to 2 per player per round to prevent credit spam.
          const key = `${g.s.round}:${me}`;
          const used = this.appraiseCounts.get(key) ?? 0;
          if (!known && aiAvailable() && used < 2) {
            this.appraiseCounts.set(key, used + 1);
            const expectedTitle = gift.title;
            const choices = [...new Set([...suggestIcons(title, 12), ...pickSome(GIFT_ICONS.map((i) => i.slug), 40)])];
            const userPickedIcon = ICON_SLUGS.has(msg.icon) && msg.icon !== "wrapped-gift";
            void trackWork(
              appraise(title, gift.hint, choices).then((r) => {
                if (!r || gift.opened || gift.title !== expectedTitle) return;
                g.setAppraisal(gift.id, expectedTitle, {
                  appraisal: r.appraisal,
                  rarity: r.rarity,
                  value: r.value,
                  icon: userPickedIcon ? undefined : r.icon,
                  reactions: r.reactions,
                });
                this.changed();
              }),
            );
          }
          this.afterWrap();
          return;
        }
        case "beginPlay":
          if (!me) return;
          g.mustHost(me);
          this.beginPlay(false);
          return;
        case "open":
          if (!me) return;
          this.apply(() => g.open(me, msg.giftId));
          return;
        case "steal":
          if (!me) return;
          this.apply(() => g.attemptSteal(me, msg.giftId));
          return;
        case "tug": {
          const duel = g.s.duel;
          if (!duel) return;
          const isThief = me === duel.thiefId;
          const isDefender = me === duel.defenderId;
          const minGap = isThief || isDefender ? 65 : 180; // anti-macro cap (~15Hz players, ~5Hz crowd)
          if (now - conn.lastTugAt < minGap) return;
          conn.lastTugAt = now;
          if (isThief) {
            duel.thiefTaps++;
            duel.pos = Math.max(-1, duel.pos - 0.135);
          } else if (isDefender) {
            duel.defenderTaps++;
            duel.pos = Math.min(1, duel.pos + 0.135);
          } else if (msg.side === "thief") {
            duel.crowdThief++;
            duel.pos = Math.max(-1, duel.pos - 0.025);
          } else if (msg.side === "defender") {
            duel.crowdDefender++;
            duel.pos = Math.min(1, duel.pos + 0.025);
          }
          return;
        }
        case "keep":
          if (!me) return;
          this.apply(() => g.keep(me));
          return;
        case "eye":
          if (!me || g.s.turn?.playerId !== me) return;
          this.broadcast(
            { t: "eye", playerId: me, giftId: typeof msg.giftId === "string" ? msg.giftId : null },
            conn,
          );
          return;
        case "cursor": {
          if (!me || g.s.phase !== "playing") return;
          if (now - conn.lastCursorAt < 65) return; // max ~15Hz
          conn.lastCursorAt = now;
          const x = Number(msg.x);
          const y = Number(msg.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          this.broadcast(
            { t: "cursor", playerId: me, x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) },
            conn,
          );
          return;
        }
        case "shake":
          if (!me || typeof msg.giftId !== "string" || !g.gift(msg.giftId)) return;
          this.broadcast({ t: "shake", playerId: me, giftId: msg.giftId }, conn);
          return;
        case "snowball": {
          if (now - conn.lastSnowAt < 450) return;
          conn.lastSnowAt = now;
          const x = Number(msg.x);
          const y = Number(msg.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          const p = g.player(me);
          this.broadcast({
            t: "snowball",
            playerId: me ?? `crowd:${conn.id}`,
            name: p?.name ?? "Crowd",
            color: p?.color ?? 3,
            x: Math.max(0.05, Math.min(0.95, x)),
            y: Math.max(0.08, Math.min(0.9, y)),
          });
          return;
        }
        case "react": {
          const emoji = typeof msg.emoji === "string" ? Array.from(msg.emoji).slice(0, 2).join("") : "";
          if (!REACTION_SET.has(emoji)) return;
          this.broadcast({ t: "reaction", playerId: me ?? "spectator", emoji });
          return;
        }
        case "vote": {
          if (g.s.phase !== "reveal" || typeof msg.giftId !== "string") return;
          const voterKey = me ? `p:${me}` : `s:${conn.id}`;
          g.vote(voterKey, msg.giftId);
          break;
        }
        case "again": {
          if (!me) return;
          this.clearAllTimers();
          this.usedLines.clear();
          g.playAgain(me);
          this.scheduledTurn = -1;
          break;
        }
        case "ping":
          this.send(conn, { t: "pong", at: msg.at, serverNow: Date.now() });
          return;
        default:
          return;
      }
      this.changed();
    } catch (err) {
      if (err instanceof GameError) this.send(conn, { t: "error", code: err.code, message: err.message });
      else {
        console.error("[hub] handler error", err);
        this.send(conn, { t: "error", code: "server", message: "Something went sideways. Try again." });
      }
    }
  }

  private clearAllTimers() {
    for (const t of this.botTimers) clearTimeout(t);
    this.botTimers.clear();
    this.thinkingBots = 0;
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    if (this.phaseTimer) clearTimeout(this.phaseTimer);
    this.phaseTimer = null;
    if (this.duelTimer) clearInterval(this.duelTimer);
    this.duelTimer = null;
  }

  dispose() {
    this.clearAllTimers();
    for (const t of this.disconnectTimers.values()) clearTimeout(t);
    this.disconnectTimers.clear();
  }

  rearmAfterRestore() {
    this.scheduledTurn = -1;
    this.storyFor = this.game.s.recap?.story ? this.game.s.round : -1;
    for (const p of this.game.s.players) if (!p.isBot) p.connected = false;
    this.changed();
  }
}

function pickSome<T>(arr: T[], n: number): T[] {
  const out: T[] = [];
  for (let i = 0; i < n && arr.length; i++) out.push(arr[randomInt(arr.length)]);
  return out;
}

function fallbackStory(g: Game): string {
  const r = g.s.recap!;
  const hot = r.awards.find((a) => a.id === "hot");
  const thief = r.awards.find((a) => a.id === "thief");
  const bits = [
    `${g.seated.length} guests, ${g.s.gifts.length} mystery boxes, ${r.totalSteals} shameless yoink${r.totalSteals === 1 ? "" : "s"}${r.totalBlocks ? ` and ${r.totalBlocks} heroic block${r.totalBlocks === 1 ? "" : "s"}` : ""}.`,
  ];
  if (hot) bits.push(hot.blurb);
  if (thief) bits.push(thief.blurb);
  bits.push("Friendships were tested. Most survived.");
  return bits.join(" ");
}

// ---------- registry ----------
export function newCode(): string {
  for (let i = 0; i < 50; i++) {
    let c = "";
    for (let j = 0; j < 4; j++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
  throw new Error("no free room codes");
}

export async function createHub(opts: { bots?: number; solo?: boolean }): Promise<Hub> {
  if (rooms.size > 1200) throw new GameError("busy", "The North Pole is packed. Try again in a minute.");
  let code = newCode();
  for (let i = 0; i < 5 && (await loadRoom(code)); i++) code = newCode();
  const hub = new Hub(createRoom(code, deps));
  hub.game.s.solo = !!opts.solo;
  const bots = Math.max(0, Math.min(8, opts.bots ?? 0));
  const personas = BOT_PERSONAS.slice()
    .sort(() => Math.random() - 0.5)
    .slice(0, bots);
  for (const persona of personas) hub.game.join({ name: persona.name, avatar: persona.avatar, isBot: true, persona });
  rooms.set(code, hub);
  await hub.flush();
  return hub;
}

export async function getHub(code: string): Promise<Hub | null> {
  if (!CODE_RE.test(code)) return null;
  const live = rooms.get(code);
  if (live) {
    if (live.conns.size === 0) {
      const stored = await loadRoom(code);
      if (stored && stored.version > live.game.s.version && rooms.get(code) === live) {
        live.dispose();
        const fresh = new Hub(stored);
        rooms.set(code, fresh);
        counters.restoredRooms++;
        fresh.rearmAfterRestore();
        return fresh;
      }
    }
    return live;
  }
  const pending = loading.get(code);
  if (pending) return pending;
  const p = (async () => {
    const state = await loadRoom(code);
    if (!state) return null;
    if (Date.now() - state.updatedAt > 24 * 3600_000) {
      void trackWork(deleteRoom(code));
      return null;
    }
    const existing = rooms.get(code);
    if (existing) return existing;
    const hub = new Hub(state);
    rooms.set(code, hub);
    counters.restoredRooms++;
    console.log(`[hub] restored room ${code} (${state.phase}) from Blobs`);
    hub.rearmAfterRestore();
    return hub;
  })().finally(() => loading.delete(code));
  loading.set(code, p);
  return p;
}

export function newConn(ws: SocketLike, ip = "anon"): Conn {
  return {
    id: makeId(8),
    ip,
    ws,
    playerId: null,
    room: null,
    bucket: 45,
    bucketAt: Date.now(),
    lastCursorAt: 0,
    lastTugAt: 0,
    lastSnowAt: 0,
    closed: false,
  };
}

export async function onMessage(conn: Conn, raw: unknown) {
  const now = Date.now();
  recordMsg();
  // Token bucket: 30 msg/s sustained (covers 15Hz cursor + 15Hz duel taps), burst 50
  conn.bucket = Math.min(50, conn.bucket + ((now - conn.bucketAt) / 1000) * 30);
  conn.bucketAt = now;
  if (conn.bucket < 1) return;
  conn.bucket -= 1;
  if (typeof raw !== "string" || raw.length > LIMITS.maxMsgBytes) return;
  let msg: ClientMsg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (!msg || typeof msg !== "object" || typeof (msg as { t?: unknown }).t !== "string") return;
  if (msg.t === "hello") {
    if (conn.room) conn.room.detach(conn);
    const hub = await getHub(String(msg.room ?? "").toUpperCase());
    if (!hub) {
      safeSend(conn, { t: "gone" });
      return;
    }
    try {
      hub.attach(conn, msg);
    } catch (err) {
      if (err instanceof GameError) safeSend(conn, { t: "error", code: err.code, message: err.message });
      else throw err;
    }
    return;
  }
  if (msg.t === "ping" && !conn.room) {
    safeSend(conn, { t: "pong", at: msg.at, serverNow: Date.now() });
    return;
  }
  conn.room?.handle(conn, msg);
}

export function onClose(conn: Conn) {
  conn.closed = true;
  conn.room?.detach(conn);
}

function safeSend(conn: Conn, msg: ServerMsg) {
  if (conn.ws.readyState !== 1) return;
  try {
    conn.ws.send(JSON.stringify(msg));
  } catch {
    /* ignore */
  }
}

export function stats(sockets: number): ServerStats {
  const now = Date.now();
  let playersOnline = 0;
  let botsThinking = 0;
  let activeDuels = 0;
  for (const h of rooms.values()) {
    playersOnline += h.game.s.players.filter((p) => !p.isBot && p.connected).length;
    botsThinking += h.thinkingBots;
    if (h.game.s.duel) activeDuels++;
  }
  const utilization = {
    sockets: Number(Math.min(1, sockets / 180).toFixed(3)),
    rooms: Number(Math.min(1, rooms.size / 400).toFixed(3)),
    duels: Number(Math.min(1, activeDuels / 40).toFixed(3)),
  };
  return {
    instance,
    uptimeMs: now - instance.bootedAt,
    rooms: rooms.size,
    playersOnline,
    sockets,
    botsThinking,
    activeDuels,
    messagesPerMin: messagesPerMin(),
    giftsUnwrapped: counters.giftsUnwrapped,
    giftsYoinked: counters.giftsYoinked,
    duelsBlocked: counters.duelsBlocked,
    restoredRooms: counters.restoredRooms,
    memoryMb: Math.round(process.memoryUsage().rss / 1e6),
    utilization,
  };
}

export async function flushAll() {
  await Promise.allSettled([...rooms.values()].map((h) => h.flush()));
}

export function allHubs() {
  return rooms;
}

/** Evict idle rooms from memory (they stay in Blobs for a day). */
setInterval(() => {
  const now = Date.now();
  for (const [code, hub] of rooms) {
    if (hub.conns.size === 0 && now - hub.lastActivity > 20 * 60_000) {
      void trackWork(
        hub.flush().finally(() => {
          // Re-check in case a player reconnected while the Blob snapshot was flushing
          if (hub.conns.size === 0 && rooms.get(code) === hub) {
            hub.dispose();
            rooms.delete(code);
          }
        }),
      );
    }
  }
}, 60_000).unref();

// ---------- deploy handoff ----------
let siteUrl: string | null = null;
let handingOff = false;
export function setSiteUrl(url: string | undefined) {
  if (url && !siteUrl) siteUrl = url.replace(/\/$/, "");
}
export const handoff = { checks: 0, handedOff: 0 };

async function checkSuperseded() {
  if (handingOff || !siteUrl || !instance.deployId || instance.deployId === "0") return;
  let open = 0;
  for (const h of rooms.values()) open += h.conns.size;
  if (open === 0) return;
  handoff.checks++;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(`${siteUrl}/api/health`, {
      signal: ctrl.signal,
      headers: { "cache-control": "no-cache" },
    });
    clearTimeout(t);
    if (!res.ok) return;
    const live = (await res.json()) as { deployId?: string | null };
    if (!live.deployId || live.deployId === instance.deployId) return;
    handingOff = true;
    console.log(`[handoff] deploy ${live.deployId} is live; handing ${rooms.size} rooms over from ${instance.deployId}`);
    await flushAll();
    for (const h of rooms.values()) {
      for (const c of h.conns) {
        try {
          c.ws.close(1012, "New version deployed");
        } catch {
          /* ignore */
        }
      }
      h.dispose();
    }
    handoff.handedOff += rooms.size;
    rooms.clear();
  } catch {
    /* network hiccup */
  }
}
setInterval(() => void checkSuperseded(), 5000).unref();
