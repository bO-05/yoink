// Realtime client: one WebSocket to Netlify Server, auto-reconnect, clock sync, tiny store.
import type { ClientMsg, InstanceInfo, PublicRoom, ServerMsg, WrapStyle } from "../shared/types.ts";

export type ConnStatus = "connecting" | "open" | "reconnecting" | "gone" | "closed";

export interface YouInfo {
  playerId: string | null;
  spectator: boolean;
  myGiftId: string | null;
  myWrap: { title: string; icon: string; hint: string; wrap: WrapStyle } | null;
}

export interface ClientState {
  status: ConnStatus;
  room: PublicRoom | null;
  you: YouInfo;
  instance: InstanceInfo | null;
  latencyMs: number | null;
  reconnects: number;
  lastCloseReason: string;
}

type FxListener = (msg: ServerMsg) => void;

const identityKey = (code: string) => `yoink:id:${code}`;

export function loadIdentity(code: string): { playerId: string; token: string } | null {
  try {
    const raw = localStorage.getItem(identityKey(code));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function saveIdentity(code: string, playerId: string, token: string) {
  try {
    localStorage.setItem(identityKey(code), JSON.stringify({ playerId, token }));
  } catch {
    /* private mode */
  }
}
export function clearIdentity(code: string) {
  try {
    localStorage.removeItem(identityKey(code));
  } catch {
    /* ignore */
  }
}

export class GameClient {
  state: ClientState = {
    status: "connecting",
    room: null,
    you: { playerId: null, spectator: true, myGiftId: null, myWrap: null },
    instance: null,
    latencyMs: null,
    reconnects: 0,
    lastCloseReason: "",
  };
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private fxListeners = new Set<FxListener>();
  private retry = 0;
  private stopped = false;
  private pingTimer: number | null = null;
  private retryTimer: number | null = null;
  offset = 0; // serverNow - localNow
  private hello: Extract<ClientMsg, { t: "hello" }>;

  code: string;
  constructor(code: string, opts: { name?: string; avatar?: string; spectate?: boolean }) {
    this.code = code;
    const id = loadIdentity(code);
    let nonce: string | undefined;
    try {
      nonce = sessionStorage.getItem(`yoink:nonce:${code}`) ?? undefined;
      if (!nonce) {
        nonce = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8);
        sessionStorage.setItem(`yoink:nonce:${code}`, nonce);
      }
    } catch {
      /* ignore */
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
      ws.send(JSON.stringify(this.hello));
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
      this.set({ status: "reconnecting", reconnects: this.state.reconnects + 1, lastCloseReason: ev.reason || "" });
      const delay = ev.code === 1012 ? 50 : Math.min(8000, 400 * 2 ** this.retry) + Math.random() * 300;
      this.retry++;
      this.retryTimer = window.setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => {
      /* close follows */
    };
  }

  private ping() {
    this.send({ t: "ping", at: Date.now() });
  }

  private receive(msg: ServerMsg) {
    switch (msg.t) {
      case "welcome": {
        if (msg.you.playerId && msg.you.token) {
          saveIdentity(this.code, msg.you.playerId, msg.you.token);
          this.hello = { t: "hello", room: this.code, playerId: msg.you.playerId, token: msg.you.token };
        }
        this.offset = msg.room.serverNow - Date.now();
        this.set({
          status: "open",
          room: msg.room,
          instance: msg.instance,
          you: {
            playerId: msg.you.playerId,
            spectator: msg.you.spectator,
            myGiftId: msg.you.myGiftId,
            myWrap: msg.you.myWrap,
          },
        });
        break;
      }
      case "state": {
        const you = this.state.you;
        const me = msg.room.players.find((p) => p.id === you.playerId);
        this.set({
          room: msg.room,
          you: {
            ...you,
            myGiftId: msg.myGiftId ?? you.myGiftId,
            spectator: you.playerId ? !me : true,
          },
        });
        break;
      }
      case "pong": {
        const rtt = Date.now() - msg.at;
        this.offset = msg.serverNow - (msg.at + rtt / 2);
        this.set({ latencyMs: rtt });
        break;
      }
      case "gone":
        this.set({ status: "gone" });
        break;
      default:
        break;
    }
    for (const f of this.fxListeners) f(msg);
  }

  send(msg: ClientMsg) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  /** Re-send hello with a name (used after the join form when we connected as a viewer). */
  joinAs(name: string, avatar: string) {
    this.hello = { t: "hello", room: this.code, name, avatar };
    this.send(this.hello);
  }

  rememberWrap(w: YouInfo["myWrap"]) {
    this.set({ you: { ...this.state.you, myWrap: w } });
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
