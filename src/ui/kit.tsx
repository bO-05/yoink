import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { PLAYER_COLORS } from "../shared/rules.ts";
import type { PublicPlayer } from "../shared/types.ts";
import { isMuted, onMuteChange, setMuted, unlockAudio } from "../fx/sound.ts";

export function Icon({ slug, size = 48, alt = "", style, className }: { slug?: string; size?: number; alt?: string; style?: CSSProperties; className?: string }) {
  const [bad, setBad] = useState(false);
  const src = !slug || bad ? "/icons/wrapped-gift.webp" : `/icons/${slug}.webp`;
  return (
    <img
      className={`ico ${className ?? ""}`}
      src={src}
      width={size}
      height={size}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      style={style}
      onError={() => setBad(true)}
    />
  );
}

export function Avatar({ player, size = 44, ring = true }: { player: Pick<PublicPlayer, "avatar" | "color" | "connected" | "isBot">; size?: number; ring?: boolean }) {
  const color = PLAYER_COLORS[player.color % PLAYER_COLORS.length];
  return (
    <span className="avatar" style={{ width: size, height: size, ["--c" as string]: ring ? color : "transparent" } as CSSProperties}>
      <Icon slug={player.avatar} size={Math.round(size * 0.72)} />
      {!player.isBot && <span className="dot" style={{ background: player.connected ? "#3ddc97" : "#6b7a73" }} title={player.connected ? "Online" : "Away"} />}
    </span>
  );
}

export function playerColor(p?: { color: number }) {
  return PLAYER_COLORS[(p?.color ?? 0) % PLAYER_COLORS.length];
}

// ---------- toasts ----------
type Toast = { id: number; text: string; kind: "info" | "err" };
let toasts: Toast[] = [];
let tid = 0;
const tl = new Set<() => void>();
export function toast(text: string, kind: Toast["kind"] = "info") {
  const id = ++tid;
  toasts = [...toasts.slice(-2), { id, text, kind }];
  tl.forEach((f) => f());
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    tl.forEach((f) => f());
  }, 3200);
}
export function Toasts() {
  const list = useSyncExternalStore(
    (f) => {
      tl.add(f);
      return () => tl.delete(f);
    },
    () => toasts,
  );
  return (
    <div className="toasts" role="status" aria-live="polite">
      <AnimatePresence>
        {list.map((t) => (
          <motion.div
            key={t.id}
            className={`toast ${t.kind === "err" ? "err" : ""}`}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// ---------- snow ----------
export function Snow({ density = 1 }: { density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = c.getContext("2d")!;
    let w = 0,
      h = 0,
      raf = 0;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const resize = () => {
      w = c.width = innerWidth * dpr;
      h = c.height = innerHeight * dpr;
    };
    resize();
    addEventListener("resize", resize);
    const n = Math.round((innerWidth * innerHeight) / 14000 * density);
    const flakes = Array.from({ length: n }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: (Math.random() * 1.8 + 0.6) * dpr,
      s: (Math.random() * 0.5 + 0.25) * dpr,
      d: Math.random() * Math.PI * 2,
      o: Math.random() * 0.5 + 0.25,
    }));
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(50, t - last) / 16.7;
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.s * dt;
        f.d += 0.01 * dt;
        f.x += Math.sin(f.d) * 0.3 * dpr * dt;
        if (f.y > h + 5) {
          f.y = -5;
          f.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${f.o})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const vis = () => {
      cancelAnimationFrame(raf);
      if (document.visibilityState === "visible") {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [density]);
  return <canvas ref={ref} className="snow" aria-hidden />;
}

// ---------- QR ----------
export function QR({ text, size = 180 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(text, { type: "svg", margin: 1, color: { dark: "#0b1512", light: "#fdf6e9" }, errorCorrectionLevel: "M" }).then(setSvg);
  }, [text]);
  return (
    <div
      role="img"
      aria-label={`QR code to join: ${text}`}
      style={{ width: size, height: size, borderRadius: 18, overflow: "hidden", background: "#fdf6e9", padding: 8 }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

// ---------- countdown ----------
export function useNow(client: { now(): number } | null, hz = 4) {
  const [t, setT] = useState(() => (client ? client.now() : Date.now()));
  useEffect(() => {
    const i = setInterval(() => setT(client ? client.now() : Date.now()), 1000 / hz);
    return () => clearInterval(i);
  }, [client, hz]);
  return t;
}

export function TimerRing({ deadline, total, now, size = 54 }: { deadline: number | null; total: number; now: number; size?: number }) {
  if (!deadline) return null;
  const left = Math.max(0, deadline - now);
  const frac = Math.max(0, Math.min(1, left / total));
  const secs = Math.ceil(left / 1000);
  const r = size / 2 - 5;
  const C = 2 * Math.PI * r;
  const urgent = secs <= 8;
  return (
    <div style={{ position: "relative", width: size, height: size }} aria-label={`${secs} seconds left`} role="timer">
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.12)" strokeWidth="5" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={urgent ? "#ff4d4d" : "#ffd166"}
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - frac)}
          style={{ transition: "stroke-dashoffset .25s linear, stroke .3s" }}
        />
      </svg>
      <span
        className="mono"
        style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontWeight: 800, fontSize: size * 0.32, color: urgent ? "#ff8080" : "inherit" }}
      >
        {secs}
      </span>
    </div>
  );
}

export function MuteButton() {
  const m = useSyncExternalStore(onMuteChange, isMuted);
  return (
    <button
      className="icon-btn"
      onClick={() => {
        unlockAudio();
        setMuted(!m);
      }}
      aria-label={m ? "Unmute sounds" : "Mute sounds"}
      title={m ? "Sound off" : "Sound on"}
    >
      {m ? "🔇" : "🔊"}
    </button>
  );
}

export function Logo({ small }: { small?: boolean }) {
  return (
    <a className="logo" href="/" aria-label="YOINK! home" style={small ? { fontSize: 19 } : undefined}>
      <img src="/icons/wrapped-gift.webp" alt="" width={34} height={34} />
      <span>
        YOINK<span style={{ color: "var(--red)" }}>!</span>
      </span>
    </a>
  );
}

export function Modal({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={label}
        >
          <motion.div
            className="modal card"
            initial={{ y: 30, scale: 0.97, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function copy(text: string, msg = "Link copied!") {
  if (!navigator.clipboard) {
    toast(`Copy this link: ${text}`);
    return;
  }
  navigator.clipboard.writeText(text).then(
    () => toast(msg),
    () => toast(`Copy this link: ${text}`),
  );
}

export async function share(url: string, title: string, text: string) {
  if (navigator.share) {
    try {
      await navigator.share({ url, title, text });
      return;
    } catch {
      /* cancelled */
    }
  }
  copy(url);
}
