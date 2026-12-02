import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useRoom } from "./Room.tsx";
import { serverStats, type StatsResponse } from "../net/api.ts";
import { Icon, toast } from "../ui/kit.tsx";

/**
 * Slide-over Live Netlify Server Inspector.
 * Click the topbar "Netlify Server" pill during any party to inspect real-time WebSocket frames,
 * ORCA utilization gauges, and test instant disconnect/reconnect recovery live.
 */
export function InspectorDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, client, room } = useRoom();
  const [st, setSt] = useState<StatsResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const load = () =>
      serverStats()
        .then((s) => alive && setSt(s))
        .catch(() => {});
    load();
    const i = setInterval(() => document.visibilityState === "visible" && load(), 2000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => {
      alive = false;
      clearInterval(i);
      removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const frames = state.frames.slice().reverse().slice(0, 18);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="drawer-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Live Netlify Server Inspector"
        >
          <motion.aside
            className="drawer"
            initial={{ x: 420 }}
            animate={{ x: 0 }}
            exit={{ x: 420 }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-head">
              <div className="row">
                <span className="live-dot" />
                <div>
                  <p className="eyebrow" style={{ margin: 0 }}>
                    Live Telemetry
                  </p>
                  <strong style={{ fontSize: 18 }}>Netlify Server Inspector</strong>
                </div>
              </div>
              <button className="icon-btn" onClick={onClose} aria-label="Close inspector">
                ×
              </button>
            </div>

            <div className="drawer-body">
              <div className="insp-grid">
                <div className="insp-box">
                  <span className="dim small">Instance</span>
                  <strong className="mono">{state.instance?.id ?? "—"}</strong>
                </div>
                <div className="insp-box">
                  <span className="dim small">Region</span>
                  <strong className="mono">{state.instance?.region ?? "—"}</strong>
                </div>
                <div className="insp-box">
                  <span className="dim small">WS Latency</span>
                  <strong className="mono">{state.latencyMs != null ? `${state.latencyMs} ms` : "—"}</strong>
                </div>
                <div className="insp-box">
                  <span className="dim small">Room Version</span>
                  <strong className="mono">v{room.version}</strong>
                </div>
              </div>

              {st && (
                <div className="insp-section">
                  <p className="eyebrow">ORCA Health Check Utilization</p>
                  <UtilBar label={`WebSockets (${st.sockets}/180)`} frac={st.utilization.sockets} />
                  <UtilBar label={`Live Rooms (${st.rooms}/400)`} frac={st.utilization.rooms} />
                  <UtilBar label={`Active 20Hz Duels (${st.activeDuels}/40)`} frac={st.utilization.duels} />
                  <p className="dim small" style={{ margin: "6px 0 0" }}>
                    RSS {st.memoryMb} MB · {st.messagesPerMin} msgs/min · {st.restoredRooms} Blobs restores · AI{" "}
                    {st.ai.enabled ? `on (${st.ai.calls} calls)` : "local fallback"}
                  </p>
                </div>
              )}

              <div className="insp-section">
                <p className="eyebrow">Prove it live</p>
                <div className="stack" style={{ gap: 8 }}>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      toast("Dropping WebSocket… watch it auto-recover!");
                      client.simulateDisconnect();
                    }}
                  >
                    <Icon slug="counterclockwise-arrows-button" size={18} /> Test disconnect & reconnect
                  </button>
                  <a
                    className="btn btn-sm"
                    href={`/p/${room.code}?guest=1`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Icon slug="mobile-phone" size={18} /> Open 2nd player window
                  </a>
                  <a className="btn btn-ghost btn-sm" href="/how" target="_blank" rel="noreferrer">
                    Full architecture breakdown →
                  </a>
                </div>
              </div>

              <div className="insp-section">
                <p className="eyebrow">Live WebSocket stream (/api/ws)</p>
                <ul className="frame-list mono">
                  {frames.map((f) => (
                    <li key={f.id} className={f.dir}>
                      <span className="dir">{f.dir === "in" ? "←" : "→"}</span>
                      <span className="ft">{f.t}</span>
                      <span className="fi dim">{f.info}</span>
                    </li>
                  ))}
                  {frames.length === 0 && <li className="dim">Waiting for frames…</li>}
                </ul>
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function UtilBar({ label, frac }: { label: string; frac: number }) {
  const pct = Math.max(2, Math.min(100, Math.round(frac * 100)));
  return (
    <div className="util-row">
      <div className="row" style={{ justifyContent: "space-between", fontSize: 12 }}>
        <span>{label}</span>
        <span className="mono dim">{Math.round(frac * 100)}%</span>
      </div>
      <div className="util-track">
        <div className="util-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
