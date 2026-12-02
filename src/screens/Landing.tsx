import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { hasWebGL } from "../scene3d/materials.ts";
const HeroStage3D = lazy(() => import("../scene3d/HeroStage3D.tsx"));
import { AnimatePresence, motion } from "motion/react";
import confetti from "canvas-confetti";
import { navigate } from "../App.tsx";
import { createRoom, serverStats, type StatsResponse } from "../net/api.ts";
import { GiftBox } from "../ui/GiftBox.tsx";
import { Icon, Logo, MuteButton, Snow, toast } from "../ui/kit.tsx";
import { sfx, unlockAudio } from "../fx/sound.ts";
import { CODE_RE, normalizeCode } from "../shared/rules.ts";
import type { WrapStyle } from "../shared/types.ts";

const HERO: {
  wrap: WrapStyle;
  x: number;
  y: number;
  s: number;
  r: number;
  d: number;
  peek: { icon: string; title: string; rarity: string };
}[] = [
  {
    wrap: { pattern: "stripes", paper: 0, ribbon: 0 },
    x: 6,
    y: 36,
    s: 188,
    r: -8,
    d: 0,
    peek: { icon: "keyboard", title: "Gold-Plated Mech Keyboard", rarity: "LEGENDARY" },
  },
  {
    wrap: { pattern: "dots", paper: 1, ribbon: 1 },
    x: 52,
    y: 44,
    s: 168,
    r: 7,
    d: 0.4,
    peek: { icon: "hot-beverage", title: "Tiny Espresso Machine", rarity: "RARE" },
  },
  {
    wrap: { pattern: "stars", paper: 2, ribbon: 0 },
    x: 28,
    y: 4,
    s: 150,
    r: 4,
    d: 0.8,
    peek: { icon: "potato", title: "Signed Emotional Support Potato", rarity: "CURSED" },
  },
  {
    wrap: { pattern: "candy", paper: 7, ribbon: 3 },
    x: 66,
    y: 6,
    s: 122,
    r: -10,
    d: 1.2,
    peek: { icon: "socks", title: "Socks With Your Boss's Face", rarity: "CHAOTIC" },
  },
  {
    wrap: { pattern: "plaid", paper: 4, ribbon: 0 },
    x: 0,
    y: 2,
    s: 112,
    r: 12,
    d: 1.6,
    peek: { icon: "teddy-bear", title: "Heated Weighted Sloth", rarity: "COZY" },
  },
  {
    wrap: { pattern: "kraft", paper: 0, ribbon: 2 },
    x: 35,
    y: 66,
    s: 118,
    r: -4,
    d: 2,
    peek: { icon: "crown", title: "Inflatable Crown of Chaos", rarity: "LEGENDARY" },
  },
];

export function Landing() {
  const [busy, setBusy] = useState<"host" | "solo" | null>(null);
  const [code, setCode] = useState("");
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [popped, setPopped] = useState<number | null>(null);
  const [webgl] = useState(() => hasWebGL());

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

  function peekHero(idx: number) {
    unlockAudio();
    sfx.rip();
    setTimeout(() => sfx.reveal(), 120);
    setPopped(idx);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      confetti({
        particleCount: 45,
        spread: 65,
        startVelocity: 32,
        origin: { x: 0.72, y: 0.42 },
        colors: ["#ffd166", "#ff4d4d", "#3ddc97", "#fdf6e9"],
      });
    }
    setTimeout(() => setPopped((cur) => (cur === idx ? null : cur)), 2400);
  }

  return (
    <>
      <Snow density={0.85} />
      <div className="garland" aria-hidden />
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
            <motion.p className="eyebrow hero-eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              Holiday party game · 3–16 players + unlimited crowd · <span className="nowrap">no sign-up</span>
            </motion.p>
            <motion.h1
              className="display hero-title"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 }}
            >
              Unwrap it.
              <br />
              Or <span className="yoink-word">YOINK</span> it.
            </motion.h1>
            <motion.p
              className="hero-sub"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12 }}
            >
              The live White Elephant gift swap with real-time <strong>tug-of-war steal duels</strong>, trash-talking
              bots, audience snowballs, and optional real gift links sealed until the Big Reveal.
            </motion.p>
            <motion.div
              className="hero-ctas"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
            >
              <button className="btn btn-primary btn-lg" onClick={() => start("host")} disabled={!!busy}>
                {busy === "host" ? <span className="spinner" /> : <Icon slug="party-popper" size={26} />}
                Host a party
              </button>
              <button className="btn btn-gold btn-lg" onClick={() => start("solo")} disabled={!!busy}>
                {busy === "solo" ? <span className="spinner" /> : <Icon slug="robot" size={26} />}
                Play now with bots
              </button>
            </motion.div>
            <motion.form
              className="join-row"
              onSubmit={join}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
            >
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

          <div className="hero-art">
            {webgl ? (
              <Suspense fallback={<div className="hero-glow" aria-hidden />}>
                <HeroStage3D />
              </Suspense>
            ) : (
              <>
            <div className="hero-glow" aria-hidden />
            {HERO.map((h, i) => {
              const isOpen = popped === i;
              return (
                <motion.button
                  type="button"
                  key={i}
                  className={`hero-gift hero-gift-btn ${isOpen ? "popped" : ""}`}
                  style={{ left: `${h.x}%`, top: `${h.y}%` }}
                  initial={{ opacity: 0, y: 40, rotate: h.r * 2 }}
                  animate={{ opacity: 1, y: isOpen ? -16 : [0, -9, 0], rotate: isOpen ? 0 : h.r }}
                  whileHover={{ scale: 1.09, rotate: h.r * 0.4 }}
                  whileTap={{ scale: 0.94 }}
                  transition={{
                    opacity: { delay: 0.1 + i * 0.07 },
                    rotate: { delay: 0.1 + i * 0.07, type: "spring" },
                    y: { duration: 3.4 + i * 0.3, repeat: isOpen ? 0 : Infinity, ease: "easeInOut", delay: h.d },
                  }}
                  onClick={() => peekHero(i)}
                  aria-label="Tap to peek inside this gift"
                >
                  <GiftBox wrap={h.wrap} size={h.s} lid={isOpen ? 1 : 0} />
                </motion.button>
              );
            })}
            <AnimatePresence>
              {popped !== null && (
                <motion.div
                  key={popped}
                  className="hero-peek card"
                  initial={{ opacity: 0, scale: 0.5, y: 18 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.85, y: -12 }}
                  transition={{ type: "spring", stiffness: 360, damping: 20 }}
                >
                  <span className={`rarity-pill r-${HERO[popped].peek.rarity.toLowerCase()}`}>
                    {HERO[popped].peek.rarity}
                  </span>
                  <Icon slug={HERO[popped].peek.icon} size={64} />
                  <strong>{HERO[popped].peek.title}</strong>
                </motion.div>
              )}
            </AnimatePresence>
            <motion.div
              className="sticker"
              aria-hidden
              initial={{ scale: 0, rotate: -30 }}
              animate={{ scale: 1, rotate: -12 }}
              transition={{ delay: 0.65, type: "spring", stiffness: 260, damping: 12 }}
            >
              YOINK!
            </motion.div>
            <motion.div
              className="hero-hand"
              aria-hidden
              initial={{ x: 100, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.9, type: "spring" }}
            >
              <Icon slug="ninja" size={92} />
            </motion.div>
            <span className="hero-hint dim small" aria-hidden>
              Tap a gift to peek inside ✨
            </span>
              </>
            )}
          </div>
        </section>

        <section className="steps" aria-labelledby="how-title">
          <h2 id="how-title" className="display section-title">
            How it plays
          </h2>
          <div className="steps-grid">
            {[
              {
                icon: "wrapped-gift",
                t: "Wrap a mystery gift",
                d: "Name it, pick wrapping paper, add a shake hint — and optionally tuck in a real gift link or secret IOU sealed until the Reveal.",
              },
              {
                icon: "high-voltage",
                t: "Live tug-of-war YOINKs",
                d: "Try to steal someone's opened gift and a 4.5-second live tug-of-war erupts! Mash to pull it away — or block the thief cold.",
              },
              {
                icon: "ice",
                t: "Heat up, then freeze",
                d: "Every steal turns up the heat. After three yoinks the gift freezes in ice and stays with its holder for good.",
              },
              {
                icon: "trophy",
                t: "Big Reveal & poster",
                d: "Pip the elf writes your party ballad, the crowd votes on Crowd Favorite, secret gift links unlock, and you download a party poster.",
              },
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
            {
              icon: "television",
              t: "Big-screen Stage Mode + unlimited crowd",
              d: "Put /stage on a TV or livestream. Unlimited spectators scan the QR to cheer duels, lob snowballs, and vote Crowd Favorite.",
            },
            {
              icon: "laptop",
              t: "Real remote gift exchange",
              d: "Attach a real e-gift URL or IOU. The server keeps it locked away and hands it privately to whoever wins that gift at the end.",
            },
            {
              icon: "robot",
              t: "Solo or short on guests?",
              d: "Play instantly with 6 personality-packed bots who glide cursors, fight back in tug-of-war, and roast the exact gift you wrapped.",
            },
          ].map((u) => (
            <div key={u.t} className="use card">
              <Icon slug={u.icon} size={46} />
              <div>
                <strong>{u.t}</strong>
                <p className="muted">{u.d}</p>
              </div>
            </div>
          ))}
        </section>

        <section className="card hood">
          <div>
            <p className="eyebrow">Under the hood · Netlify Server</p>
            <h2 className="display section-title" style={{ marginTop: 6 }}>
              One long-lived server runs the whole party.
            </h2>
            <p className="muted">
              A 20 Hz server-authoritative tug-of-war, live multiplayer cursors, audience snowballs, server-custody gift
              secrets, and bot brains cannot run on request-scoped functions. YOINK! runs inside a single warm{" "}
              <strong>Netlify Server</strong> process with <strong>Netlify Blobs</strong> durability and{" "}
              <strong>Netlify AI Gateway</strong> appraisals.
            </p>
            <div className="row wrap-gap" style={{ marginTop: 14 }}>
              <a className="btn btn-sm" href="/how" onClick={(e) => (e.preventDefault(), navigate("/how"))}>
                See the architecture & live telemetry →
              </a>
            </div>
            <LiveStrip stats={stats} />
          </div>
          <ul className="hood-list">
            <li>
              <Icon slug="high-voltage" size={30} /> 20 Hz Tug-of-War physics on <code>/api/ws</code>
            </li>
            <li>
              <Icon slug="alarm-clock" size={30} /> Server turn clocks + <code>onStart</code> warm boot
            </li>
            <li>
              <Icon slug="shield" size={30} /> Secret gift custody + ORCA <code>onHealthCheck</code>
            </li>
            <li>
              <Icon slug="floppy-disk" size={30} /> Blobs snapshots + zero-downtime <code>1012</code> handoff
            </li>
            <li>
              <Icon slug="person-elf" size={30} /> Custom gift roasts & recaps via AI Gateway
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
          <span className="dim">3D emoji by Microsoft Fluent Emoji (MIT) · Sound by Web Audio</span>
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
    <div className="live-strip-inline" aria-label="Live server stats">
      <span className="live-dot" aria-hidden />
      {stats ? (
        <>
          <span className="pill mono">
            {stats.instance.id} · {stats.instance.region}
          </span>
          <span className="pill mono">up {fmtUptime(stats.uptimeMs)}</span>
          <span className="pill mono">
            {stats.sockets} {stats.sockets === 1 ? "socket" : "sockets"}
          </span>
          <span className="pill mono">
            {stats.giftsYoinked} {stats.giftsYoinked === 1 ? "yoink" : "yoinks"}
          </span>
        </>
      ) : (
        <span className="dim small">waking server…</span>
      )}
    </div>
  );
}
