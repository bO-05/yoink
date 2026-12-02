import { useEffect } from "react";
import { motion } from "motion/react";
import confetti from "canvas-confetti";
import { useRoom } from "./Room.tsx";
import { Avatar, Icon, share } from "../ui/kit.tsx";
import { sfx } from "../fx/sound.ts";
import type { PublicPlayer, Recap } from "../shared/types.ts";
import { navigate } from "../App.tsx";

export function Reveal() {
  const { room, isHost, client, me } = useRoom();
  const recap = room.recap;
  useEffect(() => {
    sfx.fanfare();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const end = Date.now() + 1200;
      const frame = () => {
        confetti({ particleCount: 6, angle: 60, spread: 60, origin: { x: 0 }, colors: ["#ffd166", "#ff4d4d", "#3ddc97"] });
        confetti({ particleCount: 6, angle: 120, spread: 60, origin: { x: 1 }, colors: ["#ffd166", "#ff4d4d", "#3ddc97"] });
        if (Date.now() < end) requestAnimationFrame(frame);
      };
      frame();
    }
  }, []);
  if (!recap) return null;
  const url = `${location.origin}/recap/${room.code}`;
  return (
    <div className="reveal">
      <RecapView recap={recap} meId={me?.id} live />
      <div className="reveal-actions">
        {isHost ? (
          <button className="btn btn-primary btn-lg" onClick={() => client.send({ t: "again" })}>
            <Icon slug="wrapped-gift" size={24} /> Play another round
          </button>
        ) : (
          <button className="btn btn-primary btn-lg" onClick={() => navigate("/")}>
            Host your own party
          </button>
        )}
        <button className="btn btn-lg" onClick={() => share(url, "Our YOINK! party recap", "See who yoinked what at our White Elephant party")}>
          <Icon slug="link" size={22} /> Share the recap
        </button>
      </div>
    </div>
  );
}

function fmtDur(ms: number) {
  const m = Math.max(1, Math.round(ms / 60000));
  return `${m} min`;
}

export function RecapView({ recap, meId, live }: { recap: Recap; meId?: string; live?: boolean }) {
  const p = (id?: string) => recap.players.find((x) => x.id === id);
  const gifts = recap.gifts.slice().sort((a, b) => (p(a.holderId)?.order ?? 0) - (p(b.holderId)?.order ?? 0));
  return (
    <div className="recap">
      <header className="recap-head">
        <p className="eyebrow">Party {recap.code} · {recap.players.length} guests · {fmtDur(recap.durationMs)}</p>
        <h1 className="display recap-title">The Big Reveal</h1>
        <div className="recap-stats">
          <span className="pill">
            <Icon slug="wrapped-gift" size={18} /> {recap.gifts.length} gifts
          </span>
          <span className="pill">
            <Icon slug="ninja" size={18} /> {recap.totalSteals} yoinks
          </span>
          <span className="pill">
            <Icon slug="ice" size={18} /> {recap.gifts.filter((g) => g.frozen).length} frozen
          </span>
        </div>
      </header>

      <motion.section className="card story" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Icon slug="person-elf" size={64} />
        <div>
          <p className="eyebrow">Pip the elf's recap</p>
          {recap.story ? (
            <motion.p key={recap.story} className="story-text" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              {recap.story}
            </motion.p>
          ) : (
            <p className="story-text shimmer">{live ? "Pip is writing up what happened…" : "…"}</p>
          )}
        </div>
      </motion.section>

      {recap.awards.length > 0 && (
        <section className="awards">
          {recap.awards.map((a, i) => {
            const pl = p(a.playerId);
            return (
              <motion.article
                key={a.id}
                className="card award"
                initial={{ opacity: 0, y: 20, rotate: -2 }}
                animate={{ opacity: 1, y: 0, rotate: 0 }}
                transition={{ delay: 0.2 + i * 0.12, type: "spring" }}
              >
                <Icon slug={a.icon} size={56} />
                <h3>{a.title}</h3>
                {pl ? (
                  <div className="row award-who">
                    <Avatar player={pl} size={28} /> <strong>{pl.name}</strong>
                    {pl.id === meId && <span className="you-tag">you</span>}
                  </div>
                ) : (
                  a.giftId && <strong className="award-gift">{recap.gifts.find((g) => g.id === a.giftId)?.title}</strong>
                )}
                <p className="muted small">{a.blurb}</p>
              </motion.article>
            );
          })}
        </section>
      )}

      <section className="card brought">
        <h2 className="eyebrow">Who brought what</h2>
        <ul className="brought-list">
          {gifts.map((g, i) => {
            const holder = p(g.holderId);
            const giver = p(g.broughtBy);
            return (
              <motion.li key={g.id} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + i * 0.07 }}>
                <Icon slug={g.icon} size={48} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <strong>{g.title}</strong>
                  <div className="dim small">
                    from <span className="giver">{giver ? giver.name + (giver.id === meId ? " (you)" : "") : "?"}</span> → went home with{" "}
                    <span className="holder">{holder ? holder.name + (holder.id === meId ? " (you)" : "") : "?"}</span>
                    {g.steals > 0 ? ` · yoinked ${g.steals}×` : ""}
                    {g.frozen ? " · frozen" : ""}
                  </div>
                </div>
                <Trail trail={g.trail ?? []} p={p} />
              </motion.li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Trail({ trail, p }: { trail: string[]; p: (id?: string) => PublicPlayer | undefined }) {
  if (trail.length < 2) return null;
  return (
    <div className="trail" aria-label={`Passed through ${trail.map((id) => p(id)?.name).join(", ")}`}>
      {trail.slice(-5).map((id, i) => {
        const pl = p(id);
        return pl ? (
          <span key={i} className="trail-step">
            {i > 0 && <span className="arrow">›</span>}
            <Avatar player={pl} size={24} ring={false} />
          </span>
        ) : null;
      })}
    </div>
  );
}
