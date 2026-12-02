import { useEffect, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { navigate } from "../App.tsx";
import { createRoom, serverStats, type StatsResponse } from "../net/api.ts";
import { GiftBox } from "../ui/GiftBox.tsx";
import { Icon, Logo, MuteButton, Snow, toast } from "../ui/kit.tsx";
import { sfx, unlockAudio } from "../fx/sound.ts";
import { CODE_RE, normalizeCode } from "../shared/rules.ts";
import type { WrapStyle } from "../shared/types.ts";

const HERO: { wrap: WrapStyle; x: number; y: number; s: number; r: number; d: number }[] = [
  { wrap: { pattern: "stripes", paper: 0, ribbon: 0 }, x: 8, y: 34, s: 190, r: -8, d: 0 },
  { wrap: { pattern: "dots", paper: 1, ribbon: 1 }, x: 52, y: 44, s: 170, r: 7, d: 0.4 },
  { wrap: { pattern: "stars", paper: 2, ribbon: 0 }, x: 30, y: 4, s: 150, r: 4, d: 0.8 },
  { wrap: { pattern: "candy", paper: 7, ribbon: 3 }, x: 66, y: 6, s: 120, r: -10, d: 1.2 },
  { wrap: { pattern: "plaid", paper: 4, ribbon: 0 }, x: 0, y: 0, s: 110, r: 12, d: 1.6 },
  { wrap: { pattern: "kraft", paper: 0, ribbon: 2 }, x: 36, y: 64, s: 120, r: -4, d: 2 },
];

export function Landing() {
  const [busy, setBusy] = useState<"host" | "solo" | null>(null);
  const [code, setCode] = useState("");
  const [stats, setStats] = useState<StatsResponse | null>(null);

  useEffect(() => {
    document.title = "YOINK! · The White Elephant gift swap, live";
    let alive = true;
    const load = () =>
      serverStats()
        .then((s) => alive && setStats(s))
        .catch(() => {});
    load();
    const i = setInterval(() => document.visibilityState === "visible" && load(), 6000);
    return () => {
      alive = false;
      clearInterval(i);
    };
  }, []);

  async function start(kind: "host" | "solo") {
    unlockAudio();
    sfx.pop();
    setBusy(kind);
    try {
      const c = await createRoom(kind === "solo" ? 6 : 0, kind === "solo");
      navigate(`/p/${c}${kind === "solo" ? "?quick=1" : ""}`);
    } catch (e) {
      toast((e as Error).message, "err");
      setBusy(null);
    }
  }

  function join(e: FormEvent) {
    e.preventDefault();
    const c = normalizeCode(code);
    if (!CODE_RE.test(c)) {
      toast("Party codes are 4 letters, like BKRT.", "err");
      sfx.error();
      return;
    }
    unlockAudio();
    navigate(`/p/${c}`);
  }

  return (
    <>
      <Snow />
      <main className="page landing">
        <header className="topbar">
          <Logo />
          <nav className="row">
            <a className="btn btn-ghost btn-sm" href="/how" onClick={(e) => (e.preventDefault(), navigate("/how"))}>
              How it's built
            </a>
            <MuteButton />
          </nav>
        </header>

        <section className="hero">
          <div className="hero-copy">
            <motion.p className="eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              Holiday party game · 3–16 players · <span className="nowrap">no sign-up</span>
            </motion.p>
            <motion.h1 className="display hero-title" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
              Unwrap it.
              <br />
              Or <span className="yoink-word">YOINK</span> it.
            </motion.h1>
            <motion.p className="hero-sub" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}>
              The White Elephant gift swap, played live on everyone's phone. Everyone brings a mystery gift. On your turn,
              unwrap one from the pile or steal one someone else opened. Friendships will be tested.
            </motion.p>
            <motion.div className="hero-ctas" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
              <button className="btn btn-primary btn-lg" onClick={() => start("host")} disabled={!!busy}>
                {busy === "host" ? <span className="spinner" /> : <Icon slug="party-popper" size={26} />}
                Host a party
              </button>
              <button className="btn btn-lg" onClick={() => start("solo")} disabled={!!busy}>
                {busy === "solo" ? <span className="spinner" /> : <Icon slug="robot" size={26} />}
                Play now with bots
              </button>
            </motion.div>
            <motion.form className="join-row" onSubmit={join} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>
              <label className="sr-only" htmlFor="code">
                Party code
              </label>
              <input
                id="code"
                className="input code-input"
                placeholder="Got a code?"
                value={code}
                onChange={(e) => setCode(normalizeCode(e.target.value))}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                inputMode="text"
                maxLength={4}
              />
              <button className="btn" type="submit" disabled={code.length !== 4}>
                Join
              </button>
            </motion.form>
          </div>

          <div className="hero-art" aria-hidden>
            <div className="hero-glow" />
            {HERO.map((h, i) => (
              <motion.div
                key={i}
                className="hero-gift"
                style={{ left: `${h.x}%`, top: `${h.y}%` }}
                initial={{ opacity: 0, y: 40, rotate: h.r * 2 }}
                animate={{ opacity: 1, y: [0, -10, 0], rotate: h.r }}
                transition={{
                  opacity: { delay: 0.1 + i * 0.08 },
                  rotate: { delay: 0.1 + i * 0.08, type: "spring" },
                  y: { duration: 3.2 + i * 0.3, repeat: Infinity, ease: "easeInOut", delay: h.d },
                }}
              >
                <GiftBox wrap={h.wrap} size={h.s} />
              </motion.div>
            ))}
            <motion.div
              className="sticker"
              initial={{ scale: 0, rotate: -30 }}
              animate={{ scale: 1, rotate: -12 }}
              transition={{ delay: 0.7, type: "spring", stiffness: 260, damping: 12 }}
            >
              YOINK!
            </motion.div>
            <motion.div className="hero-hand" initial={{ x: 120, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 1, type: "spring" }}>
              <Icon slug="ninja" size={96} />
            </motion.div>
          </div>
        </section>

        <LiveStrip stats={stats} />

        <section className="steps" aria-labelledby="how-title">
          <h2 id="how-title" className="display section-title">
            How it plays
          </h2>
          <div className="steps-grid">
            {[
              { icon: "wrapped-gift", t: "Bring a mystery gift", d: "Name it, pick wrapping paper, add a hint for when someone shakes the box. Or let the elves surprise you." },
              { icon: "eyes", t: "Unwrap or yoink", d: "On your turn, open a gift from the pile, or steal one someone already opened. Robbed? You go again." },
              { icon: "snowflake", t: "Three strikes, it freezes", d: "A gift stolen three times freezes. Whoever holds it keeps it. At the end, the first player gets one last swap." },
              { icon: "trophy", t: "The big reveal", d: "Find out who brought what, who stole the most, and get a recap from Pip, our resident elf." },
            ].map((s, i) => (
              <motion.article
                key={s.t}
                className="card step"
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ delay: i * 0.06 }}
              >
                <div className="step-n mono">{i + 1}</div>
                <Icon slug={s.icon} size={64} />
                <h3>{s.t}</h3>
                <p className="muted">{s.d}</p>
              </motion.article>
            ))}
          </div>
        </section>

        <section className="uses">
          {[
            { icon: "laptop", t: "Remote team party", d: "Everyone joins from their own laptop. Screen-share one tab, or just play." },
            { icon: "television", t: "Living room, big screen", d: "Put the TV view up. Everyone plays on their phone with a QR code." },
            { icon: "robot", t: "Short on players?", d: "Add bots like Aunt Carol, who steals everything and isn't sorry." },
          ].map((u) => (
            <div key={u.t} className="use">
              <Icon slug={u.icon} size={44} />
              <div>
                <strong>{u.t}</strong>
                <p className="muted">{u.d}</p>
              </div>
            </div>
          ))}
        </section>

        <section className="card hood">
          <div>
            <p className="eyebrow">Under the hood</p>
            <h2 className="display section-title" style={{ marginTop: 6 }}>
              One long-lived server holds the whole party.
            </h2>
            <p className="muted">
              Every party runs inside <strong>Netlify Server</strong>: WebSocket connections, turn clocks and bot brains live in one
              warm Node.js process. Parties are saved to Netlify Blobs, so a deploy or a nap (scale-to-zero) doesn't end the
              game. Clients reconnect on their own and pick up where they left off.
            </p>
            <a className="btn btn-sm" href="/how" onClick={(e) => (e.preventDefault(), navigate("/how"))}>
              See the architecture →
            </a>
          </div>
          <ul className="hood-list">
            <li>
              <Icon slug="high-voltage" size={30} /> WebSockets on <code>/api/ws</code>
            </li>
            <li>
              <Icon slug="alarm-clock" size={30} /> Server-side turn timers
            </li>
            <li>
              <Icon slug="robot" size={30} /> Bots that think in the server
            </li>
            <li>
              <Icon slug="floppy-disk" size={30} /> Snapshots to Netlify Blobs
            </li>
            <li>
              <Icon slug="person-elf" size={30} /> Gift appraisals by Pip, via AI Gateway
            </li>
          </ul>
        </section>

        <footer className="footer">
          <span>
            Built for Netlify Unwrapped 2026 · runs on{" "}
            <a href="https://docs.netlify.com/build/server/" target="_blank" rel="noreferrer">
              Netlify Server
            </a>
          </span>
          <span className="dim">3D emoji by Microsoft Fluent Emoji (MIT)</span>
        </footer>
      </main>
    </>
  );
}

function fmtUptime(ms: number) {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function LiveStrip({ stats }: { stats: StatsResponse | null }) {
  return (
    <section className="live-strip card" aria-label="Live server stats">
      <span className="live-dot" aria-hidden />
      <strong>Live on Netlify Server</strong>
      {stats ? (
        <>
          <span className="pill mono" title="This server instance">
            instance {stats.instance.id} · {stats.instance.region}
          </span>
          <span className="pill mono">awake {fmtUptime(stats.uptimeMs)}</span>
          <span className="pill mono">
            {stats.rooms} {stats.rooms === 1 ? "party" : "parties"}
          </span>
          <span className="pill mono">{stats.sockets} {stats.sockets === 1 ? "socket" : "sockets"} open</span>
          <span className="pill mono">{stats.giftsYoinked} {stats.giftsYoinked === 1 ? "yoink" : "yoinks"} since it woke up</span>
        </>
      ) : (
        <span className="dim">waking the server…</span>
      )}
    </section>
  );
}
