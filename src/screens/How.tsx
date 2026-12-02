import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Icon, Logo, MuteButton, Snow } from "../ui/kit.tsx";
import { serverStats, type StatsResponse } from "../net/api.ts";
import { navigate } from "../App.tsx";

function fmt(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
}

export default function How() {
  const [st, setSt] = useState<StatsResponse | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    document.title = "YOINK! · How it's built on Netlify Server";
    let alive = true;
    const load = () =>
      serverStats()
        .then((s) => {
          if (!alive) return;
          setSt(s);
          setErr(false);
        })
        .catch(() => alive && setErr(true));
    load();
    const i = setInterval(() => document.visibilityState === "visible" && load(), 3000);
    return () => {
      alive = false;
      clearInterval(i);
    };
  }, []);

  return (
    <>
      <Snow density={0.4} />
      <main className="page how">
        <header className="topbar">
          <Logo small />
          <div className="row">
            <button className="btn btn-primary btn-sm" onClick={() => navigate("/")}>
              Play
            </button>
            <MuteButton />
          </div>
        </header>

        <section className="how-hero">
          <p className="eyebrow">How it's built</p>
          <h1 className="display how-title">A party game needs a host that never leaves the room.</h1>
          <p className="muted how-lede">
            White Elephant is stateful and live. The turn clock has to keep ticking when nobody is sending a request, bots
            have to think on their own, and everyone has to see the same unwrap at the same moment. Request-scoped functions
            can't hold that. A long-lived <strong>Netlify Server</strong> process can, so YOINK! runs on one.
          </p>
        </section>

        <section className="card live-panel" aria-label="This server, live">
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <div className="row">
              <span className="live-dot" />
              <strong>This server, right now</strong>
            </div>
            <span className="dim small">refreshes every 3s from /api/stats</span>
          </div>
          {st ? (
            <div className="stat-grid">
              <Stat k="Instance" v={st.instance.id} />
              <Stat k="Region" v={st.instance.region} />
              <Stat k="Awake for" v={fmt(st.uptimeMs)} />
              <Stat k="Live parties" v={st.rooms} />
              <Stat k="Open WebSockets" v={st.sockets} />
              <Stat k="Players online" v={st.playersOnline} />
              <Stat k="Bots thinking" v={st.botsThinking} />
              <Stat k="Messages / min" v={st.messagesPerMin} />
              <Stat k="Gifts unwrapped" v={st.giftsUnwrapped} />
              <Stat k="Yoinks" v={st.giftsYoinked} />
              <Stat k="Rooms restored from Blobs" v={st.restoredRooms} />
              <Stat k="Memory" v={`${st.memoryMb} MB`} />
            </div>
          ) : (
            <p className="dim">{err ? "Couldn't reach the server. It might be waking up from scale-to-zero." : "Waking the server…"}</p>
          )}
        </section>

        <section className="arch" aria-label="Architecture diagram">
          <div className="arch-col">
            <div className="node card">
              <Icon slug="mobile-phone" size={40} />
              <strong>Every player's phone or laptop</strong>
              <span className="dim small">React UI, one WebSocket each, reconnects on its own</span>
            </div>
          </div>
          <div className="arch-link">
            <span className="mono">wss:// /api/ws</span>
            <div className="wire" />
            <span className="dim small">state, effects, reactions, "who's eyeing what"</span>
          </div>
          <div className="arch-col">
            <div className="node card server-node">
              <Icon slug="high-voltage" size={40} />
              <strong>Netlify Server: netlify/server/index.ts</strong>
              <ul className="small">
                <li>
                  <code>upgradeWebSocket()</code> for every player
                </li>
                <li>Rooms held in memory: players, gifts, turn order</li>
                <li>Turn clocks as real timers, not polling</li>
                <li>Bot brains that "eye" gifts and decide</li>
                <li>
                  <code>onShutdown</code>: save to Blobs, close with 1012
                </li>
                <li>
                  <code>onHealthCheck</code>: rooms & sockets as metrics
                </li>
              </ul>
            </div>
          </div>
          <div className="arch-col side-nodes">
            <div className="node card">
              <Icon slug="floppy-disk" size={36} />
              <strong>Netlify Blobs</strong>
              <span className="dim small">A room snapshot after every change. Survives deploys and scale-to-zero.</span>
            </div>
            <div className="node card">
              <Icon slug="person-elf" size={36} />
              <strong>Netlify AI Gateway</strong>
              <span className="dim small">Pip appraises custom gifts and writes the recap. Hard timeouts and a written fallback for every call.</span>
            </div>
          </div>
        </section>

        <section className="how-grid">
          {[
            {
              icon: "alarm-clock",
              t: "The clock lives in the server",
              d: "Each turn has a deadline set by the server. When it passes, the server plays a fair move for whoever's turn it is, even if nobody is connected. Clients only draw the countdown, synced to server time from their ping.",
            },
            {
              icon: "robot",
              t: "Bots are real players",
              d: "Twelve bots with their own personalities. They glance at gifts (you'll see their eyes on your gift), think for a human-ish moment, then unwrap or steal based on taste, greed and how hot a gift is.",
            },
            {
              icon: "counterclockwise-arrows-button",
              t: "Deploy mid-party, nobody notices",
              d: "When a new deploy goes live, the old server notices it has been replaced, saves every room to Blobs and closes its sockets with code 1012. Clients reconnect to the new deploy in about 300 ms, it restores the room and re-arms the turn clock, and the game carries on. The same path covers scale-to-zero and onShutdown.",
            },
            {
              icon: "shield",
              t: "The server is the referee",
              d: "Every move is checked on the server: whose turn it is, no instant take-backs, frozen gifts, final swap. Wrapped gifts and who brought them are never sent to browsers before the reveal. Messages are rate-limited and size-capped.",
            },
            {
              icon: "zzz",
              t: "Sleeps when it's not needed",
              d: "With no open sockets, the instance scales to zero. The next guest wakes it, and any party in progress comes back from its snapshot.",
            },
            {
              icon: "test-tube",
              t: "Tested like a game engine",
              d: "The rules engine is plain TypeScript with no I/O. 1,500 random full games (3 to 16 players) run in CI to check that every game ends with exactly one gift per player.",
            },
          ].map((c, i) => (
            <motion.article
              key={c.t}
              className="card how-card"
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: (i % 3) * 0.06 }}
            >
              <Icon slug={c.icon} size={44} />
              <h3>{c.t}</h3>
              <p className="muted">{c.d}</p>
            </motion.article>
          ))}
        </section>

        <section className="card code-card">
          <p className="eyebrow">The heart of it</p>
          <pre>
            <code>{`// netlify/server/index.ts
export const config: Config = { path: "/api/*" };

export default async (req: Request) => {
  if (new URL(req.url).pathname === "/api/ws") {
    const { socket, response } = upgradeWebSocket(req, { idleTimeout: 25 });
    const conn = newConn(socket);
    socket.addEventListener("message", (e) => onMessage(conn, e.data));
    socket.addEventListener("close", () => onClose(conn));
    return response;
  }
  // …REST: create room, room info, recap, live stats
};

onShutdown(async ({ drained }) => {
  await flushAll();                       // every room -> Netlify Blobs
  for (const s of getWebSockets()) s.close(1012, "Server restarting");
  await drained;
});`}</code>
          </pre>
        </section>

        <footer className="footer">
          <span>Made for Netlify Unwrapped 2026 · Week 1: Gifting or Games</span>
          <span className="dim">3D emoji: Microsoft Fluent Emoji (MIT) · Sounds made in the browser with Web Audio</span>
        </footer>
      </main>
    </>
  );
}

function Stat({ k, v }: { k: string; v: string | number }) {
  return (
    <div className="stat">
      <span className="dim small">{k}</span>
      <motion.strong key={String(v)} className="mono" initial={{ opacity: 0.4, y: -4 }} animate={{ opacity: 1, y: 0 }}>
        {v}
      </motion.strong>
    </div>
  );
}
