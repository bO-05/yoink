// YOINK! on Netlify Server.
// One long-lived process holds every party: WebSockets, turn clocks and bot brains in memory,
// snapshots in Netlify Blobs, small AI touches through Netlify AI Gateway.

import { getWebSockets, onHealthCheck, onShutdown, upgradeWebSocket, type Config, type Context } from "@netlify/server";
import { CODE_RE, normalizeCode } from "../../src/shared/rules.ts";
import { aiAvailable, aiStats } from "./ai.ts";
import { allHubs, createHub, flushAll, getHub, handoff, instance, newConn, onClose, onMessage, setSiteUrl, stats } from "./hub.ts";
import { loadRecap } from "./store.ts";

const APP_VERSION = "1.0.1";

export const config: Config = {
  path: "/api/*",
};

const json = (data: unknown, init: ResponseInit = {}) =>
  Response.json(data, {
    ...init,
    headers: { "cache-control": "no-store", ...(init.headers ?? {}) },
  });

// naive per-IP limiter for room creation
const creates = new Map<string, number[]>();
function allowCreate(ip: string): boolean {
  const now = Date.now();
  const list = (creates.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 12) return false;
  list.push(now);
  creates.set(ip, list);
  return true;
}
setInterval(() => creates.clear(), 10 * 60_000).unref();

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  if (context?.server?.region && instance.region === "local") instance.region = context.server.region;
  if (context?.deploy?.id && !instance.deployId) instance.deployId = context.deploy.id;
  setSiteUrl(context?.site?.url);

  if (path === "/api/ws") {
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    const { socket, response } = upgradeWebSocket(req, { idleTimeout: 25 });
    const conn = newConn(socket);
    socket.addEventListener("message", (ev) => {
      const data = (ev as MessageEvent).data;
      void onMessage(conn, typeof data === "string" ? data : null).catch((err) =>
        console.error("[ws] message error", err),
      );
    });
    socket.addEventListener("close", () => onClose(conn));
    socket.addEventListener("error", () => onClose(conn));
    return response;
  }

  if (path === "/api/rooms" && req.method === "POST") {
    if (!allowCreate(context?.ip ?? "anon")) {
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
    const code = normalizeCode(roomMatch[1]);
    const hub = CODE_RE.test(code) ? await getHub(code) : null;
    if (!hub) return json({ exists: false }, { status: 404 });
    const s = hub.game.s;
    const host = hub.game.player(s.hostId);
    return json({
      exists: true,
      code,
      phase: s.phase,
      players: hub.game.seated.length,
      host: host?.name ?? null,
      names: hub.game.seated.map((p) => p.name).slice(0, 16),
    });
  }

  const recapMatch = path.match(/^\/api\/recap\/([A-Za-z]{4})$/);
  if (recapMatch) {
    const code = normalizeCode(recapMatch[1]);
    const live = allHubs().get(code)?.game.s.recap;
    const recap = live?.story ? live : await loadRecap(code);
    if (!recap) return json({ error: "No recap yet" }, { status: 404 });
    return json(recap, { headers: { "cache-control": "public, max-age=30" } });
  }

  if (path === "/api/stats") {
    return json({ ...stats(getWebSockets().length), ai: { enabled: aiAvailable(), ...aiStats } });
  }

  if (path === "/api/health") {
    return json({ ok: true, version: APP_VERSION, instance: instance.id, deployId: instance.deployId, uptimeMs: Date.now() - instance.bootedAt, handoff });
  }

  return json({ error: "Not found" }, { status: 404 });
};

onHealthCheck(() => {
  const s = stats(getWebSockets().length);
  return {
    namedMetrics: { rooms: s.rooms, sockets: s.sockets, players_online: s.playersOnline },
  };
});

onShutdown(async ({ drained }) => {
  // Persist every party, then tell clients to hop to the new instance right away.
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
