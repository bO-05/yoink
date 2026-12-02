import { useEffect, useRef, useState } from "react";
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
      <div className="garland" aria-hidden />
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
          <p className="eyebrow">How it's built · Netlify Unwrapped 2026</p>
          <h1 className="display how-title">20 Hz tug-of-war physics needs a server that stays in the room.</h1>
          <p className="muted how-lede">
            YOINK! isn't a CRUD app with polling. Every steal triggers a live <strong>20 Hz server-authoritative tug-of-war</strong>,
            players stream live cursors and snowballs over WebSockets, bots think inside the server process, and real gift links stay
            sealed in server memory + <strong>Netlify Blobs</strong> until the Big Reveal. Every single Netlify Server lifecycle hook
            does real work.
          </p>
        </section>

        <section className="card live-panel" aria-label="This server, live">
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <div className="row">
              <span className="live-dot" />
              <strong>This Netlify Server instance, live right now</strong>
            </div>
            <span className="dim small">refreshes every 3s from /api/stats</span>
          </div>
          {st ? (
            <>
              <div className="stat-grid">
                <Stat k="Instance" v={st.instance.id} />
                <Stat k="Region" v={st.instance.region} />
                <Stat k="Warm boot (onStart)" v={st.instance.warmStartMs != null ? `${st.instance.warmStartMs} ms` : "ready"} />
                <Stat k="Awake for" v={fmt(st.uptimeMs)} />
                <Stat k="Live parties" v={st.rooms} />
                <Stat k="Open WebSockets" v={st.sockets} />
                <Stat k="Active 20Hz duels" v={st.activeDuels} />
                <Stat k="Messages / min" v={st.messagesPerMin} />
                <Stat k="Gifts unwrapped" v={st.giftsUnwrapped} />
                <Stat k="Yoinks / Blocks" v={`${st.giftsYoinked} / ${st.duelsBlocked}`} />
                <Stat k="Blobs restores" v={st.restoredRooms} />
                <Stat k="Memory (RSS)" v={`${st.memoryMb} MB`} />
              </div>
              <div className="orca-row">
                <span className="eyebrow">ORCA Health Check Utilization</span>
                <div className="orca-bars">
                  <MiniUtil label="WebSockets" frac={st.utilization.sockets} />
                  <MiniUtil label="Rooms" frac={st.utilization.rooms} />
                  <MiniUtil label="Live Duels" frac={st.utilization.duels} />
                </div>
              </div>
            </>
          ) : (
            <p className="dim">
              {err ? "Couldn't reach the server. It might be waking up from scale-to-zero." : "Waking the server…"}
            </p>
          )}
        </section>

        <WsProbe />

        <section className="arch" aria-label="Architecture diagram">
          <div className="arch-col">
            <div className="node card">
              <Icon slug="mobile-phone" size={40} />
              <strong>Players + Stage + Unlimited Crowd</strong>
              <span className="dim small">Phones, laptops, /stage big screen — 1 WebSocket each, auto-reconnect</span>
            </div>
          </div>
          <div className="arch-link">
            <span className="mono">wss://…/api/ws</span>
            <div className="wire" />
            <span className="dim small">20Hz duels, cursors, snowballs, state, reactions</span>
          </div>
          <div className="arch-col">
            <div className="node card server-node">
              <Icon slug="high-voltage" size={40} />
              <strong>Netlify Server · netlify/server/index.ts</strong>
              <ul className="small">
                <li>
                  <code>upgradeWebSocket(req, {"{ idleTimeout: 25 }"})</code>
                </li>
                <li>
                  <code>onStart</code>: warms Blobs store before traffic
                </li>
                <li>
                  <code>onHealthCheck</code>: ORCA utilization + named metrics
                </li>
                <li>
                  <code>onShutdown</code>: awaits <code>waitUntil</code>, flushes Blobs, closes <code>1012</code>
                </li>
                <li>
                  <code>scale: {"{ max: 1 }"}</code>: single authoritative physics hub
                </li>
              </ul>
            </div>
          </div>
          <div className="arch-link">
            <span className="mono">platform</span>
            <div className="wire" />
            <span className="dim small">Blobs + AI Gateway</span>
          </div>
          <div className="arch-col side-nodes">
            <div className="node card">
              <Icon slug="floppy-disk" size={36} />
              <strong>Netlify Blobs + Durable CDN</strong>
              <span className="dim small">
                Rooms survive deploys & sleeps. Completed <code>/api/recap</code> cached durably on CDN.
              </span>
            </div>
            <div className="node card">
              <Icon slug="person-elf" size={36} />
              <strong>Netlify AI Gateway</strong>
              <span className="dim small">
                1 fast Haiku call per custom gift: Pip's roast, rarity, price tag, icon, and 3 bespoke bot quips.
              </span>
            </div>
          </div>
        </section>

        <section className="how-grid">
          {[
            {
              icon: "high-voltage",
              t: "20 Hz Tug-of-War Physics",
              d: "Every steal launches a 50ms authoritative server loop with anti-macro tap caps, spring tension, bot pulling personalities, and live audience cheering — broadcast to every socket.",
            },
            {
              icon: "shield",
              t: "True Server-Side Secret Custody",
              d: "Wrapped gifts, bringers, and optional real gift links/IOUs are stripped from every public broadcast. A real gift link is delivered privately ONLY to the authenticated final winner.",
            },
            {
              icon: "counterclockwise-arrows-button",
              t: "Zero-Downtime Deploy Handoff",
              d: "When a new deploy ships, the superseded instance saves every room to Blobs and closes sockets with code 1012. Clients reconnect in ~300 ms and resume mid-turn without losing a beat.",
            },
            {
              icon: "alarm-clock",
              t: "Click the topbar pill in any game",
              d: "During any party, click the green Netlify Server pill to open the Live Server Inspector: watch real-time WS frames, ORCA utilization, and trigger a live disconnect/reconnect test.",
            },
            {
              icon: "robot",
              t: "Zero-Repetition AI-Aware Bots",
              d: "Twelve bots glide live cursors, pull in duels, and react specifically to custom gifts players write via Netlify AI Gateway — with hard timeouts and deterministic fallbacks.",
            },
            {
              icon: "test-tube",
              t: "1,500 Simulated Games in CI",
              d: "The rules + duel engine is pure TypeScript with injected clocks and RNG. 1,500 full randomized games (3–16 players, with blocks & steals) prove termination and secret custody.",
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
          <p className="eyebrow">netlify/server/index.ts</p>
          <pre>
            <code>{`export const config: Config = { path: "/api/*", scale: { max: 1 } };

onStart(async () => { await warmStore(); });

onHealthCheck(() => {
  const s = stats(getWebSockets().length);
  return {
    utilization: { websocket_pool: s.utilization.sockets, live_duels: s.utilization.duels },
    namedMetrics: { rooms: s.rooms, sockets: s.sockets, active_duels: s.activeDuels },
  };
});

onShutdown(async ({ drained }) => {
  await awaitPendingWork(4000);           // wait for in-flight AI recaps / Blobs
  await flushAll();                       // snapshot every live room
  for (const s of getWebSockets()) s.close(1012, "Server restarting");
  await drained;
});`}</code>
          </pre>
        </section>

        <footer className="footer">
          <span>Made for Netlify Unwrapped 2026 · Week 1: Gifting or Games</span>
          <span className="dim">3D emoji: Microsoft Fluent Emoji (MIT) · Sounds: Web Audio API</span>
        </footer>
      </main>
    </>
  );
}

/** Interactive "Prove It" WebSocket ping & reconnect tester right on /how. */
function WsProbe() {
  const [status, setStatus] = useState<"idle" | "open" | "reconnecting">("idle");
  const [rtts, setRtts] = useState<number[]>([]);
  const [drops, setDrops] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);

  function connect() {
    wsRef.current?.close();
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/api/ws`);
    wsRef.current = ws;
    ws.onopen = () => {
      setStatus("open");
      ws.send(JSON.stringify({ t: "ping", at: Date.now() }));
    };
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data);
        if (m.t === "pong") setRtts((r) => [...r.slice(-7), Date.now() - m.at]);
      } catch {
        /* ignore */
      }
    };
    ws.onclose = (ev) => {
      if (ev.code === 4000) {
        setStatus("reconnecting");
        setTimeout(connect, 100);
      } else {
        setStatus("idle");
      }
    };
  }

  useEffect(() => () => wsRef.current?.close(), []);

  return (
    <section className="card ws-probe">
      <div className="row wrap-gap" style={{ justifyContent: "space-between" }}>
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>
            Interactive proof
          </p>
          <strong style={{ fontSize: 20 }}>Test a live WebSocket directly against this Netlify Server</strong>
        </div>
        <div className="row wrap-gap">
          {status !== "open" ? (
            <button className="btn btn-primary btn-sm" onClick={connect}>
              ⚡ Open live WebSocket
            </button>
          ) : (
            <>
              <button
                className="btn btn-sm"
                onClick={() => wsRef.current?.send(JSON.stringify({ t: "ping", at: Date.now() }))}
              >
                Ping server
              </button>
              <button
                className="btn btn-gold btn-sm"
                onClick={() => {
                  setDrops((d) => d + 1);
                  wsRef.current?.close(4000, "Simulated drop");
                }}
              >
                Simulate disconnect & auto-reconnect
              </button>
            </>
          )}
        </div>
      </div>
      {rtts.length > 0 && (
        <div className="row wrap-gap" style={{ marginTop: 12 }}>
          <span className="pill">
            <span className="live-dot" /> {status === "open" ? "Connected" : "Reconnecting…"}
          </span>
          {rtts.map((ms, i) => (
            <span key={i} className="pill mono">
              {ms} ms
            </span>
          ))}
          {drops > 0 && <span className="pill mono">✓ recovered {drops}×</span>}
        </div>
      )}
    </section>
  );
}

function MiniUtil({ label, frac }: { label: string; frac: number }) {
  return (
    <div className="mini-util">
      <div className="row" style={{ justifyContent: "space-between", fontSize: 12 }}>
        <span className="dim">{label}</span>
        <span className="mono">{Math.round(frac * 100)}%</span>
      </div>
      <div className="util-track">
        <div className="util-fill" style={{ width: `${Math.max(3, Math.round(frac * 100))}%` }} />
      </div>
    </div>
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
