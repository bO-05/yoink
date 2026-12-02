import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import confetti from "canvas-confetti";
import { useRoom } from "./Room.tsx";
import { GiftBox } from "../ui/GiftBox.tsx";
import { Avatar, Icon } from "../ui/kit.tsx";
import { sfx, vibrate } from "../fx/sound.ts";
import type { ServerMsg, WrapStyle } from "../shared/types.ts";

type Fx = Extract<ServerMsg, { t: "fx" }> & { key: number; wrap?: WrapStyle };

const DURATION: Record<Fx["kind"], number> = { open: 3300, own: 3600, steal: 2600, swap: 2600, frozen: 1900 };
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function burst(colors = ["#ffd166", "#ff4d4d", "#3ddc97", "#fdf6e9", "#4cc9f0"]) {
  if (reduced()) return;
  confetti({ particleCount: 90, spread: 80, startVelocity: 42, origin: { y: 0.45 }, colors, scalar: 1.1, ticks: 160, disableForReducedMotion: true });
}

export function FxLayer() {
  const { client, room } = useRoom();
  const [queue, setQueue] = useState<Fx[]>([]);
  const keyRef = useRef(0);
  const roomRef = useRef(room);
  roomRef.current = room;

  useEffect(
    () =>
      client.onFx((m) => {
        if (m.t !== "fx") return;
        // capture wrapping paper now: by the time we render, state may say it's opened
        const g = roomRef.current.gifts.find((x) => x.id === m.giftId);
        setQueue((q) => [...q.slice(-3), { ...m, key: ++keyRef.current, wrap: g?.wrap }]);
      }),
    [client],
  );

  const cur = queue[0];
  useEffect(() => {
    if (!cur) return;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), queue.length > 1 ? DURATION[cur.kind] * 0.7 : DURATION[cur.kind]);
    return () => clearTimeout(t);
  }, [cur, queue.length]);

  return (
    <AnimatePresence mode="wait">
      {cur && (
        <motion.div
          key={cur.key}
          className={`fx-scrim fx-${cur.kind}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.25 } }}
          onClick={() => setQueue((q) => q.slice(1))}
          aria-live="assertive"
        >
          {(cur.kind === "open" || cur.kind === "own") && <OpenFx fx={cur} />}
          {(cur.kind === "steal" || cur.kind === "swap") && <StealFx fx={cur} />}
          {cur.kind === "frozen" && <FrozenFx fx={cur} />}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function OpenFx({ fx }: { fx: Fx }) {
  const { room, player, me } = useRoom();
  const g = room.gifts.find((x) => x.id === fx.giftId);
  const actor = player(fx.actor);
  const [stage, setStage] = useState(0);
  useEffect(() => {
    sfx.shake();
    const a = setTimeout(() => {
      setStage(1);
      sfx.rip();
      vibrate(40);
    }, 650);
    const b = setTimeout(() => {
      setStage(2);
      sfx.reveal();
      burst();
    }, 1000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  const wrap = fx.wrap ?? g?.wrap ?? { pattern: "stripes", paper: 0, ribbon: 0 };
  const isMe = actor?.id === me?.id;
  return (
    <div className="fx-center">
      <div className="fx-stage">
        <div className="rays" data-on={stage >= 2} />
        {stage < 2 && (
          <motion.div className={stage === 0 ? "shaking-loop" : ""} animate={stage === 1 ? { scale: 1.15, opacity: 0, y: 30 } : {}} transition={{ duration: 0.35 }}>
            <GiftBox wrap={wrap} size={200} lid={stage >= 1 ? 1 : 0} />
          </motion.div>
        )}
        {stage >= 1 && (
          <div className="paper-bits" aria-hidden>
            {Array.from({ length: 10 }).map((_, i) => (
              <motion.span
                key={i}
                style={{ background: i % 2 ? "var(--paper, #e63946)" : "#fffaf0" }}
                initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
                animate={{ x: Math.cos((i / 10) * Math.PI * 2) * 220, y: Math.sin((i / 10) * Math.PI * 2) * 180 + 80, rotate: 360 * (i % 2 ? 1 : -1), opacity: 0 }}
                transition={{ duration: 0.9, ease: "easeOut" }}
              />
            ))}
          </div>
        )}
        {stage >= 2 && (
          <motion.div className="fx-item" initial={{ scale: 0.2, y: 40, rotate: -15 }} animate={{ scale: 1, y: 0, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 12 }}>
            <Icon slug={g?.icon} size={180} alt={g?.title ?? ""} />
          </motion.div>
        )}
      </div>
      <AnimatePresence>
        {stage >= 2 && (
          <motion.div className="fx-caption" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
            <p className="eyebrow">{isMe ? "You unwrapped" : `${actor?.name ?? "Someone"} unwrapped`}</p>
            <h2 className="display fx-title">{g?.title ?? "…"}</h2>
            {fx.kind === "own" && <p className="fx-own">…the gift you brought yourself. Awkward. (Only you know.)</p>}
            {g?.appraisal && (
              <p className="appraisal">
                <Icon slug="person-elf" size={26} /> <span>“{g.appraisal}”</span>
              </p>
            )}
            {fx.line && actor && (
              <p className="fx-line">
                <Avatar player={actor} size={26} /> {fx.line}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StealFx({ fx }: { fx: Fx }) {
  const { room, player, me } = useRoom();
  const g = room.gifts.find((x) => x.id === fx.giftId);
  const actor = player(fx.actor);
  const target = player(fx.target);
  useEffect(() => {
    sfx.yoink();
    vibrate(fx.target === me?.id ? [80, 40, 120] : 50);
  }, [fx.target, me?.id]);
  const victimIsMe = target?.id === me?.id;
  return (
    <div className="fx-center">
      <motion.div className="stamp display" initial={{ scale: 3, rotate: -25, opacity: 0 }} animate={{ scale: 1, rotate: -8, opacity: 1 }} transition={{ type: "spring", stiffness: 500, damping: 18 }}>
        {fx.kind === "swap" ? "SWAP!" : "YOINK!"}
      </motion.div>
      <div className="steal-row">
        {actor && (
          <div className="steal-who">
            <Avatar player={actor} size={84} />
            <strong>{actor.id === me?.id ? "You" : actor.name}</strong>
          </div>
        )}
        <div className="steal-track">
          <motion.div initial={{ x: 120, rotate: 20 }} animate={{ x: -120, rotate: -10 }} transition={{ duration: 0.7, ease: [0.3, 1.4, 0.5, 1], delay: 0.15 }}>
            <Icon slug={g?.icon} size={96} />
          </motion.div>
        </div>
        {target && (
          <motion.div className="steal-who" animate={{ x: [0, -6, 6, -4, 0] }} transition={{ delay: 0.6, duration: 0.4 }}>
            <Avatar player={target} size={84} />
            <strong>{victimIsMe ? "You" : target.name}</strong>
          </motion.div>
        )}
      </div>
      <motion.div className="fx-caption" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
        <h2 className="display fx-title small">
          {victimIsMe ? `${actor?.name} took your ${g?.title}!` : `${actor?.id === me?.id ? "You" : actor?.name} took ${g?.title}`}
        </h2>
        {fx.line && actor && (
          <p className="fx-line">
            <Avatar player={actor} size={26} /> {fx.line}
          </p>
        )}
        {victimIsMe && fx.kind === "steal" && <p className="muted">Your move: unwrap something new, or yoink from someone else.</p>}
      </motion.div>
    </div>
  );
}

function FrozenFx({ fx }: { fx: Fx }) {
  const { room, player } = useRoom();
  const g = room.gifts.find((x) => x.id === fx.giftId);
  const actor = player(fx.actor);
  useEffect(() => {
    sfx.frozen();
  }, []);
  return (
    <div className="fx-center">
      <motion.div initial={{ scale: 0.4, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 200, damping: 10 }} className="frozen-ico">
        <Icon slug={g?.icon} size={140} />
        <Icon slug="ice" size={90} className="ice-over" />
      </motion.div>
      <div className="fx-caption">
        <p className="eyebrow">Frozen solid</p>
        <h2 className="display fx-title small">
          {g?.title} is {actor?.name}'s forever
        </h2>
      </div>
    </div>
  );
}
