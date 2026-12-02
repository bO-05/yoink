// Shared types between the Netlify Server game engine and the browser client.

export type Phase = "lobby" | "wrapping" | "playing" | "reveal";

export type WrapPattern =
  | "stripes"
  | "dots"
  | "plaid"
  | "stars"
  | "candy"
  | "zigzag"
  | "snow"
  | "kraft";

export type GiftRarity = "COZY" | "RARE" | "CHAOTIC" | "CURSED" | "LEGENDARY";

export interface WrapStyle {
  pattern: WrapPattern;
  /** index into PAPER_COLORS */
  paper: number;
  /** index into RIBBON_COLORS */
  ribbon: number;
}

/** A curated, ready-made gift idea (used by "Surprise me" and by bots). */
export interface GiftIdea {
  /** <= 36 chars, Title Case not required, no trailing period */
  title: string;
  /** slug of an icon in GIFT_ICONS */
  icon: string;
  /** what you notice when you shake the box, <= 60 chars */
  hint: string;
  /** a witty one-line appraisal by the elf, <= 90 chars */
  appraisal: string;
}

export interface GiftIcon {
  /** kebab-case slug, file at /icons/<slug>.webp */
  slug: string;
  /** human label, e.g. "Rubber duck" */
  label: string;
  /** extra search words */
  keywords: string[];
}

export interface BotPersona {
  id: string;
  name: string;
  /** icon slug used as avatar */
  avatar: string;
  /** 0 = always unwraps, 1 = steals whenever it can */
  greed: number;
  tagline: string;
  lines: {
    open: string[];
    steal: string[];
    stolen: string[];
    frozen: string[];
    ownGift: string[];
    finale: string[];
  };
}

export interface PublicGift {
  id: string;
  /** seat number on the pile (stable ordering) */
  slot: number;
  wrap: WrapStyle;
  hint: string;
  opened: boolean;
  /** only present once opened */
  title?: string;
  icon?: string;
  appraisal?: string;
  rarity?: GiftRarity;
  value?: string;
  holderId?: string;
  steals: number;
  frozen: boolean;
  /** whether the giver attached a real gift link or secret IOU (contents stay hidden on server) */
  hasSecret?: boolean;
  /** only present in reveal phase */
  broughtBy?: string;
  /** who touched this gift, in order (only once opened) */
  trail?: string[];
  /** live Crowd Favorite votes during reveal */
  votes?: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: string;
  color: number;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  wrapped: boolean;
  /** position in the turn order (0-based), once the game starts */
  order: number;
  giftId?: string;
  stats: { steals: number; stolenFrom: number; opened: number; blocks: number };
}

export interface TurnInfo {
  playerId: string;
  kind: "normal" | "stolen" | "final";
  /** gift id the player can't immediately steal back */
  noStealBack?: string;
  /** gifts that successfully blocked this player during this turn */
  blockedGifts?: string[];
  deadline: number | null;
  /** turn counter, increments each turn */
  n: number;
}

/** Live server-authoritative tug-of-war duel when a player attempts a YOINK. */
export interface PublicDuel {
  id: string;
  giftId: string;
  thiefId: string;
  defenderId: string;
  /** -1 = thief wins, +1 = defender blocks */
  pos: number;
  thiefTaps: number;
  defenderTaps: number;
  crowdThief: number;
  crowdDefender: number;
  startedAt: number;
  endsAt: number;
}

export interface FeedItem {
  id: number;
  at: number;
  kind:
    | "join"
    | "leave"
    | "open"
    | "steal"
    | "block"
    | "frozen"
    | "swap"
    | "keep"
    | "say"
    | "system"
    | "timeout";
  text: string;
  actor?: string;
  target?: string;
  giftId?: string;
}

export interface Settings {
  turnSeconds: number;
  maxSteals: number;
  wrapSeconds: number;
  duels: boolean;
}

export interface Award {
  id: string;
  title: string;
  icon: string;
  playerId?: string;
  giftId?: string;
  blurb: string;
  tone?: "gold" | "crimson" | "ice" | "plum";
}

export interface Recap {
  code: string;
  endedAt: number;
  story: string;
  awards: Award[];
  players: PublicPlayer[];
  gifts: PublicGift[];
  totalSteals: number;
  totalBlocks: number;
  durationMs: number;
  aiPowered: boolean;
}

export interface PublicRoom {
  code: string;
  phase: Phase;
  hostId: string;
  settings: Settings;
  players: PublicPlayer[];
  gifts: PublicGift[];
  turn: TurnInfo | null;
  duel: PublicDuel | null;
  wrapDeadline: number | null;
  feed: FeedItem[];
  recap: Recap | null;
  startedAt: number | null;
  crowdCount: number;
  crowdFavoriteId: string | null;
  version: number;
  serverNow: number;
}

export interface SecretGiftDelivery {
  giftId: string;
  giftTitle: string;
  fromName: string;
  note: string;
}

/** Messages from client to server */
export type ClientMsg =
  | {
      t: "hello";
      room: string;
      playerId?: string;
      token?: string;
      name?: string;
      avatar?: string;
      spectate?: boolean;
      nonce?: string;
    }
  | { t: "rename"; name: string; avatar: string }
  | { t: "settings"; settings: Partial<Settings> }
  | { t: "addBot" }
  | { t: "kick"; playerId: string }
  | { t: "start" }
  | { t: "wrap"; title: string; icon: string; hint: string; wrap: WrapStyle; secret?: string }
  | { t: "beginPlay" }
  | { t: "open"; giftId: string }
  | { t: "steal"; giftId: string }
  | { t: "tug"; side?: "thief" | "defender" }
  | { t: "keep" }
  | { t: "eye"; giftId: string | null }
  | { t: "cursor"; x: number; y: number }
  | { t: "shake"; giftId: string }
  | { t: "snowball"; x: number; y: number }
  | { t: "react"; emoji: string }
  | { t: "vote"; giftId: string }
  | { t: "again" }
  | { t: "ping"; at: number };

/** Messages from server to client */
export type ServerMsg =
  | {
      t: "welcome";
      you: {
        playerId: string | null;
        token: string | null;
        spectator: boolean;
        myGiftId: string | null;
        myWrap: { title: string; icon: string; hint: string; wrap: WrapStyle; secret?: string } | null;
        myVote: string | null;
        wonSecret: SecretGiftDelivery | null;
      };
      room: PublicRoom;
      instance: InstanceInfo;
    }
  | {
      t: "state";
      room: PublicRoom;
      myGiftId?: string | null;
      wonSecret?: SecretGiftDelivery | null;
    }
  | { t: "duel"; duel: PublicDuel }
  | { t: "eye"; playerId: string; giftId: string | null }
  | { t: "cursor"; playerId: string; x: number; y: number }
  | { t: "shake"; playerId: string; giftId: string }
  | { t: "snowball"; playerId: string; name: string; color: number; x: number; y: number }
  | { t: "reaction"; playerId: string; emoji: string }
  | {
      t: "fx";
      kind: "open" | "steal" | "block" | "frozen" | "swap" | "own";
      actor: string;
      target?: string;
      giftId: string;
      line?: string;
    }
  | { t: "error"; code: string; message: string }
  | { t: "pong"; at: number; serverNow: number }
  | { t: "gone" };

export interface InstanceInfo {
  id: string;
  region: string;
  bootedAt: number;
  deployId: string | null;
  warmStartMs?: number;
}

export interface ServerStats {
  instance: InstanceInfo;
  uptimeMs: number;
  rooms: number;
  playersOnline: number;
  sockets: number;
  botsThinking: number;
  activeDuels: number;
  messagesPerMin: number;
  giftsUnwrapped: number;
  giftsYoinked: number;
  duelsBlocked: number;
  restoredRooms: number;
  memoryMb: number;
  utilization: { sockets: number; rooms: number; duels: number };
}
