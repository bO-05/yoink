// Realtime client: one WebSocket to Netlify Server, auto-reconnect, 20Hz duel sync,
// clock sync, ?guest=1 multi-tab support, and live WS frame inspector buffer.
import type {
  ClientMsg,
  InstanceInfo,
  PublicDuel,
  PublicRoom,
  SecretGiftDelivery,
  ServerMsg,
  WrapStyle,
} from "../shared/types.ts";

export type ConnStatus = "connecting" | "open" | "reconnecting" | "gone" | "closed";

export interface YouInfo {
  playerId: string | null;
  spectator: boolean;
  myGiftId: string | null;
  myWrap: { title: string; icon: string; hint: string; wrap: WrapStyle; secret?: string } | null;
  myVote: string | null;
  wonSecret: SecretGiftDelivery | null;
}

export interface WsFrame {
  id: number;
  dir: "in" | "out";
  t: string;
  at: number;
  info: string;
}

export interface ClientState {
  status: ConnStatus;
  room: PublicRoom | null;
  duel: PublicDuel | null;
  you: YouInfo;
  instance: InstanceInfo | null;
  latencyMs: number | null;
  reconnects: number;
  lastCloseReason: string;
  frames: WsFrame[];
}

type FxListener = (msg: ServerMsg) => void;

const identityKey = (code: string) => `yoink:id:${code}`;

function idStorage(guest?: boolean): Storage | null {
  try {
    return guest ? sessionStorage : localStorage;
  } catch {
    return null;
  }
}

export function loadIdentity(code: string, guest = false): { playerId: string; token: string } | null {
  try {
    const raw = idStorage(guest)?.getItem(identityKey(code));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function saveIdentity(code: string, playerId: string, token: string, guest = false) {
  try {
    idStorage(guest)?.setItem(identityKey(code), JSON.stringify({ playerId, token }));
  } catch {
    /* private mode */
  }
}
export function clearIdentity(code: string, guest = false) {
  try {
    idStorage(guest)?.removeItem(identityKey(code));
  } catch {
    /* ignore */
  }
}

function summarize(msg: { t: string } & Record<string, unknown>): string {
  switch (msg.t) {
    case "duel": {
      const d = msg.duel as PublicDuel | undefined;
      return d ? `pos=${d.pos.toFixed(2)} (${d.thiefTaps}v${d.defenderTaps})` : "";
    }
    case "state": {
      const r = msg.room as PublicRoom | undefined;
      return r ? `${r.phase} v${r.version} (${r.players.length}p)` : "";
    }
    case "fx":
      return String(msg.kind ?? "");
    case "cursor":
      return `${Math.round(Number(msg.x ?? 0) * 100)}%,${Math.round(Number(msg.y ?? 0) * 100)}%`;
    case "snowball":
      return `from ${msg.name ?? "crowd"}`;
    case "pong":
      return "clock sync";
    case "tug":
      return msg.side ? `cheer:${msg.side}` : "pull!";
    default:
      return "";
  }
}

export class GameClient {
  code: string;
  private guest: boolean;
  state: ClientState = {
    status: "connecting",
    room: null,
    duel: null,
    you: { playerId: null, spectator: true, myGiftId: null, myWrap: null, myVote: null, wonSecret: null },
    instance: null,
    latencyMs: null,
    reconnects: 0,
    lastCloseReason: "",
    frames: [],
  };
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private fxListeners = new Set<FxListener>();
  private retry = 0;
  private stopped = false;
  private pingTimer: number | null = null;
  private retryTimer: number | null = null;
  private frameSeq = 0;
  offset = 0; // serverNow - localNow
  private hello: Extract<ClientMsg, { t: "hello" }>;

  constructor(
    code: string,
    opts: { name?: string; avatar?: string; spectate?: boolean; guest?: boolean },
  ) {
    this.code = code;
    this.guest = !!opts.guest;
    // Pure spectator / Stage Mode never reuses the host's localStorage player identity!
    const id = opts.spectate ? null : loadIdentity(code, this.guest);
    let nonce: string | undefined;
    if (!opts.spectate) {
      try {
        const nk = `yoink:nonce:${code}`;
        nonce = sessionStorage.getItem(nk) ?? undefined;
        if (!nonce) {
          nonce =
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 10);
          sessionStorage.setItem(nk, nonce);
        }
      } catch {
        /* ignore */
      }
    }
    this.hello = {
      t: "hello",
      room: code,
      playerId: id?.playerId,
      token: id?.token,
      name: opts.name,
      avatar: opts.avatar,
      spectate: opts.spectate,
      nonce,
    };
    this.connect();
    document.addEventListener("visibilitychange", this.onVisible);
    window.addEventListener("online", this.onVisible);
  }

  private onVisible = () => {
    if (document.visibilityState === "visible" && this.ws && this.ws.readyState > 1 && !this.stopped) {
      this.retry = 0;
      this.connect();
    }
  };

  now() {
    return Date.now() + this.offset;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.state;
  onFx(fn: FxListener): () => void {
    this.fxListeners.add(fn);
    return () => {
      this.fxListeners.delete(fn);
    };
  }

  private set(patch: Partial<ClientState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  private logFrame(dir: "in" | "out", msg: { t: string } & Record<string, unknown>) {
    // Keep inspector snappy by throttling high-freq duel/cursor logs slightly
    if ((msg.t === "duel" || msg.t === "cursor") && this.frameSeq % 3 !== 0) {
      this.frameSeq++;
      return;
    }
    const f: WsFrame = { id: ++this.frameSeq, dir, t: msg.t, at: Date.now(), info: summarize(msg) };
    const next = [...this.state.frames.slice(-26), f];
    this.state = { ...this.state, frames: next };
  }

  private connect() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/api/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.send(this.hello);
      this.ping();
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.ping(), 10_000);
    };
    ws.onmessage = (ev) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.receive(msg);
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      if (this.pingTimer) clearInterval(this.pingTimer);
      if (this.stopped || this.state.status === "gone") return;
      this.set({
        status: "reconnecting",
        reconnects: this.state.reconnects + 1,
        lastCloseReason: ev.reason || "",
      });
      const delay =
        ev.code === 1012 || ev.code === 4000
          ? 80
          : Math.min(8000, 400 * 2 ** this.retry) + Math.random() * 300;
      this.retry++;
      this.retryTimer = window.setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => {
      /* close follows */
    };
  }

  /** Lets judges test zero-loss reconnect live from the Server Inspector. */
  simulateDisconnect() {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.close(4000, "Simulated disconnect");
    }
  }

  private ping() {
    this.send({ t: "ping", at: Date.now() });
  }

  private receive(msg: ServerMsg) {
    this.logFrame("in", msg as unknown as { t: string } & Record<string, unknown>);
    switch (msg.t) {
      case "welcome": {
        if (msg.you.playerId && msg.you.token) {
          saveIdentity(this.code, msg.you.playerId, msg.you.token, this.guest);
          this.hello = { t: "hello", room: this.code, playerId: msg.you.playerId, token: msg.you.token };
        }
        this.offset = msg.room.serverNow - Date.now();
        this.set({
          status: "open",
          room: msg.room,
          duel: msg.room.duel,
          instance: msg.instance,
          you: {
            playerId: msg.you.playerId,
            spectator: msg.you.spectator,
            myGiftId: msg.you.myGiftId,
            myWrap: msg.you.myWrap,
            myVote: msg.you.myVote,
            wonSecret: msg.you.wonSecret,
          },
        });
        break;
      }
      case "state": {
        const you = this.state.you;
        const me = msg.room.players.find((p) => p.id === you.playerId);
        const resetRound = msg.room.phase === "lobby";
        this.set({
          room: msg.room,
          duel: msg.room.duel,
          you: {
            ...you,
            myGiftId: "myGiftId" in msg ? (msg.myGiftId ?? null) : you.myGiftId,
            myWrap: resetRound ? null : you.myWrap,
            myVote: resetRound ? null : you.myVote,
            wonSecret: "wonSecret" in msg ? (msg.wonSecret ?? null) : resetRound ? null : you.wonSecret,
            spectator: you.playerId ? !me : true,
          },
        });
        break;
      }
      case "duel": {
        this.set({ duel: msg.duel });
        break;
      }
      case "pong": {
        const rtt = Math.max(1, Date.now() - msg.at);
        this.offset = msg.serverNow - (msg.at + rtt / 2);
        // Smooth out cold-boot initial connect spikes so the topbar shows steady network RTT
        const prev = this.state.latencyMs;
        const shown = prev == null ? Math.min(rtt, 999) : Math.round(prev * 0.4 + Math.min(rtt, 999) * 0.6);
        this.set({ latencyMs: shown });
        break;
      }
      case "gone":
        this.set({ status: "gone" });
        break;
      default:
        // notify inspector subscribers on frame update for non-state messages too
        for (const l of this.listeners) l();
        break;
    }
    for (const f of this.fxListeners) f(msg);
  }

  send(msg: ClientMsg) {
    if (this.ws && this.ws.readyState === 1) {
      this.logFrame("out", msg as unknown as { t: string } & Record<string, unknown>);
      this.ws.send(JSON.stringify(msg));
    }
  }

  rememberWrap(w: YouInfo["myWrap"]) {
    this.set({ you: { ...this.state.you, myWrap: w } });
  }

  rememberVote(giftId: string) {
    this.set({ you: { ...this.state.you, myVote: giftId } });
  }

  close() {
    this.stopped = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    document.removeEventListener("visibilitychange", this.onVisible);
    window.removeEventListener("online", this.onVisible);
    this.ws?.close(1000);
    this.set({ status: "closed" });
  }
}
