import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRoom } from "./Room.tsx";
import { Avatar, playerColor } from "../ui/kit.tsx";
import { sfx } from "../fx/sound.ts";
import { PLAYER_COLORS } from "../shared/rules.ts";

interface CursorPos {
  playerId: string;
  x: number;
  y: number;
  at: number;
}

interface Snowball {
  id: number;
  x: number;
  y: number;
  name: string;
  color: string;
}

/**
 * Renders live multiplayer cursors (streamed over WebSockets) and audience-thrown snowballs
 * across the active tabletop & Stage view.
 */
export function LiveCanvas() {
  const { client, player, room, me } = useRoom();
  const [cursors, setCursors] = useState<Record<string, CursorPos>>({});
  const [balls, setBalls] = useState<Snowball[]>([]);
  const seq = useRef(0);

  useEffect(
    () =>
      client.onFx((m) => {
        if (m.t === "cursor") {
          setCursors((c) => ({ ...c, [m.playerId]: { playerId: m.playerId, x: m.x, y: m.y, at: Date.now() } }));
        } else if (m.t === "snowball") {
          const id = ++seq.current;
          sfx.snowball();
          setBalls((b) => [
            ...b.slice(-14),
            {
              id,
              x: m.x,
              y: m.y,
              name: m.name,
              color: PLAYER_COLORS[m.color % PLAYER_COLORS.length],
            },
          ]);
          setTimeout(() => setBalls((b) => b.filter((s) => s.id !== id)), 1350);
        }
      }),
    [client],
  );

  // Fade out idle cursors after 3.5s
  useEffect(() => {
    const i = setInterval(() => {
      const now = Date.now();
      setCursors((c) => {
        let changed = false;
        const next: Record<string, CursorPos> = {};
        for (const [k, v] of Object.entries(c)) {
          if (now - v.at < 3500) next[k] = v;
          else changed = true;
        }
        return changed ? next : c;
      });
    }, 1000);
    return () => clearInterval(i);
  }, []);

  // Stream our own desktop pointer over the playing table (~12Hz)
  const lastSent = useRef(0);
  useEffect(() => {
    if (room.phase !== "playing" || !me) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const now = Date.now();
      if (now - lastSent.current < 85) return;
      lastSent.current = now;
      client.send({ t: "cursor", x: e.clientX / innerWidth, y: e.clientY / innerHeight });
    };
    addEventListener("pointermove", onMove, { passive: true });
    return () => removeEventListener("pointermove", onMove);
  }, [room.phase, me, client]);

  const list = Object.values(cursors).filter((c) => c.playerId !== me?.id);

  return (
    <div className="live-overlay" aria-hidden>
      {room.phase === "playing" &&
        list.map((c) => {
          const p = player(c.playerId);
          if (!p) return null;
          return (
            <motion.div
              key={c.playerId}
              className="live-cursor"
              animate={{
                left: `${Math.max(6, Math.min(58, c.x * 66))}%`,
                top: `${Math.max(20, Math.min(68, c.y * 72))}%`,
              }}
              transition={{ type: "spring", stiffness: 220, damping: 24 }}
              style={{ ["--pc" as string]: playerColor(p) }}
            >
              <Avatar player={p} size={22} ring={false} />
              <span>{p.name}</span>
            </motion.div>
          );
        })}

      <AnimatePresence>
        {balls.map((b) => (
          <motion.div
            key={b.id}
            className="snowball-hit"
            style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%` }}
            initial={{ scale: 2.2, opacity: 0.4, y: 120 }}
            animate={{ scale: [2.2, 0.9, 1.15], opacity: [0.5, 1, 0], y: [120, 0, -6] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.25, ease: "easeOut" }}
          >
            <div className="splat" />
            <span className="splat-name" style={{ borderColor: b.color }}>
              ❄️ {b.name}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
