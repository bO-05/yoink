// YOINK! on Netlify Server.
// One long-lived process runs every party: WebSockets, 20Hz tug-of-war duel physics,
// live cursors, turn clocks and bot brains in memory; snapshots in Netlify Blobs;
// bespoke appraisals & recaps through Netlify AI Gateway.

import {
  getWebSockets,
  onHealthCheck,
  onShutdown,
  onStart,
  upgradeWebSocket,
  type Config,
  type Context,
} from "@netlify/server";
import { CODE_RE, normalizeCode } from "../../src/shared/rules.ts";
import { aiAvailable, aiStats } from "./ai.ts";
import {
  allHubs,
  awaitPendingWork,
  createHub,
  flushAll,
  getHub,
  handoff,
  instance,
  newConn,
  onClose,
  onMessage,
  setSiteUrl,
  setWaitUntilBridge,
  stats,
} from "./hub.ts";
import { loadRecap, warmStore } from "./store.ts";

const APP_VERSION = "3.1.0";

export const config: Config = {
  path: "/api/*",
  // Pin max=1 while live physics rooms live in memory, preventing cross-instance split-brain
  // on any plan; Blobs snapshots + 1012 handoff preserve durability across deploys and sleeps.
  scale: { max: 1 },
};

const SEC_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
};

const json = (data: unknown, init: ResponseInit = {}) =>
  Response.json(data, {
    ...init,
    headers: { "cache-control": "no-store", ...SEC_HEADERS, ...(init.headers ?? {}) },
  });

// Per-IP sliding-window limiters & WS cap
const creates = new Map<string, number[]>();
const lookups = new Map<string, number[]>();
const socketsByIp = new Map<string, number>();

function allowWindow(map: Map<string, number[]>, ip: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (map.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) return false;
  list.push(now);
  map.set(ip, list);
  return true;
}
setInterval(() => {
  creates.clear();
  lookups.clear();
}, 10 * 60_000).unref();

function originAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser clients (smoke tests, CLI)
  try {
    const o = new URL(origin);
    const reqUrl = new URL(req.url);
    if (o.host === reqUrl.host) return true;
    // Allow this project's own Netlify deploy previews (e.g. <id>--yoink-party.netlify.app)
    if (o.hostname.endsWith(`--${reqUrl.hostname}`)) return true;
    // Allow localhost only during local development
    if (instance.region === "local" && (o.hostname === "localhost" || o.hostname === "127.0.0.1")) return true;
    return false;
  } catch {
    return false;
  }
}

onStart(async () => {
  const t0 = Date.now();
  if (process.env.URL) setSiteUrl(process.env.URL);
  await warmStore();
  instance.warmStartMs = Date.now() - t0;
  console.log(`[start] YOINK! v${APP_VERSION} instance=${instance.id} warmed in ${instance.warmStartMs}ms`);
});

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const ip = context?.ip ?? "anon";
  if (context?.server?.region && instance.region === "local") instance.region = context.server.region;
  if (context?.deploy?.id && !instance.deployId) instance.deployId = context.deploy.id;
  setSiteUrl(context?.site?.url);
  if (typeof context?.waitUntil === "function") {
    setWaitUntilBridge((p) => context.waitUntil(p));
  }

  if (path === "/api/ws") {
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426, headers: SEC_HEADERS });
    }
    if (!originAllowed(req)) {
      return new Response("Origin not allowed", { status: 403, headers: SEC_HEADERS });
    }
    const openForIp = socketsByIp.get(ip) ?? 0;
    if (openForIp >= 14) {
      return new Response("Too many connections from this network", { status: 429, headers: SEC_HEADERS });
    }
    const { socket, response } = upgradeWebSocket(req, { idleTimeout: 25 });
    socketsByIp.set(ip, openForIp + 1);
    const conn = newConn(socket, ip);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      const cur = (socketsByIp.get(ip) ?? 1) - 1;
      if (cur <= 0) socketsByIp.delete(ip);
      else socketsByIp.set(ip, cur);
      onClose(conn);
    };
    socket.addEventListener("message", (ev) => {
      const data = (ev as MessageEvent).data;
      void onMessage(conn, typeof data === "string" ? data : null).catch((err) =>
        console.error("[ws] message error", err),
      );
    });
    socket.addEventListener("close", release);
    socket.addEventListener("error", release);
    return response;
  }

  if (path === "/api/rooms" && req.method === "POST") {
    if (!allowWindow(creates, ip, 14, 60_000)) {
      return json({ error: "Easy there, Santa. Too many parties at once." }, { status: 429 });
    }
    let bots = 0;
    let solo = false;
    try {
      const body = (await req.json()) as { bots?: number; solo?: boolean };
      bots = Number(body?.bots) || 0;
      solo = body?.solo === true;
    } catch {
      /* empty body is fine */
    }
    const hub = await createHub({ bots, solo });
    return json({ code: hub.code }, { status: 201 });
  }

  const roomMatch = path.match(/^\/api\/rooms\/([A-Za-z]{4})$/);
  if (roomMatch && req.method === "GET") {
    if (!allowWindow(lookups, ip, 40, 60_000)) {
      return json({ error: "Too many lookups" }, { status: 429 });
    }
    const code = normalizeCode(roomMatch[1]);
    const hub = CODE_RE.test(code) ? await getHub(code) : null;
    if (!hub) return json({ exists: false }, { status: 404 });
    const s = hub.game.s;
    const host = hub.game.player(s.hostId);
    // Do not expose full guest name lists unauthenticated
    return json({
      exists: true,
      code,
      phase: s.phase,
      players: hub.game.seated.length,
      crowd: hub.crowdCount,
      host: host?.name ?? null,
    });
  }

  const recapMatch = path.match(/^\/api\/recap\/([A-Za-z]{4})$/);
  if (recapMatch) {
    if (!allowWindow(lookups, ip, 40, 60_000)) {
      return json({ error: "Too many lookups" }, { status: 429 });
    }
    const code = normalizeCode(recapMatch[1]);
    const live = allHubs().get(code)?.game.s.recap;
    const recap = live?.story ? live : await loadRecap(code);
    if (!recap) return json({ error: "No recap yet" }, { status: 404 });
    // Completed recaps are cached durably on Netlify's CDN with fast SWR for Round 2 updates.
    const cacheHeaders: Record<string, string> = recap.story
      ? {
          "cache-control": "public, max-age=30",
          "netlify-cdn-cache-control": "public, max-age=120, stale-while-revalidate=600, durable",
        }
      : { "cache-control": "no-store" };
    return json(recap, { headers: cacheHeaders });
  }

  if (path === "/api/stats") {
    return json({ ...stats(getWebSockets().length), ai: { enabled: aiAvailable(), ...aiStats } });
  }

  if (path === "/api/health") {
    return json({
      ok: true,
      version: APP_VERSION,
      instance: instance.id,
      deployId: instance.deployId,
      uptimeMs: Date.now() - instance.bootedAt,
      handoff,
    });
  }

  return json({ error: "Not found" }, { status: 404 });
};

// Feed Netlify's ORCA load-aware router with live utilization + observability metrics.
onHealthCheck(() => {
  const s = stats(getWebSockets().length);
  return {
    utilization: {
      websocket_pool: s.utilization.sockets,
      active_rooms: s.utilization.rooms,
      live_duels: s.utilization.duels,
    },
    namedMetrics: {
      rooms: s.rooms,
      sockets: s.sockets,
      players_online: s.playersOnline,
      active_duels: s.activeDuels,
      bots_thinking: s.botsThinking,
      messages_per_min: s.messagesPerMin,
    },
  };
});

onShutdown(async ({ drained }) => {
  await awaitPendingWork(4000);
  await flushAll();
  for (const socket of getWebSockets()) {
    try {
      socket.close(1012, "Server restarting");
    } catch {
      /* already closed */
    }
  }
  await drained;
});
