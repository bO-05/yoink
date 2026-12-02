import { useEffect, useState } from "react";
import { motion } from "motion/react";
import confetti from "canvas-confetti";
import { useRoom } from "./Room.tsx";
import { Avatar, Icon, share, toast } from "../ui/kit.tsx";
import { sfx } from "../fx/sound.ts";
import { downloadPoster } from "./Poster.ts";
import type { PublicPlayer, Recap, SecretGiftDelivery } from "../shared/types.ts";
import { navigate } from "../App.tsx";

export function Reveal() {
  const { room, isHost, client, me, state } = useRoom();
  const recap = room.recap;
  const [posterBusy, setPosterBusy] = useState(false);

  useEffect(() => {
    sfx.fanfare();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const end = Date.now() + 1300;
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

  async function savePoster() {
    if (!recap) return;
    setPosterBusy(true);
    try {
      await downloadPoster(recap);
      toast("Party poster downloaded!");
    } catch {
      toast("Couldn't render poster.", "err");
    } finally {
      setPosterBusy(false);
    }
  }

  return (
    <div className="reveal">
      {state.you.wonSecret && <SecretEnvelope secret={state.you.wonSecret} />}
      <RecapView
        recap={{ ...recap, gifts: room.gifts }}
        meId={me?.id}
        live
        crowdFavoriteId={room.crowdFavoriteId}
        myVote={state.you.myVote}
        onVote={(gid) => {
          sfx.vote();
          client.rememberVote(gid);
          client.send({ t: "vote", giftId: gid });
        }}
      />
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
        <button className="btn btn-gold btn-lg" onClick={savePoster} disabled={posterBusy}>
          <Icon slug="sparkles" size={22} /> {posterBusy ? "Rendering…" : "Download poster (PNG)"}
        </button>
        <button
          className="btn btn-lg"
          onClick={() => share(url, "Our YOINK! party recap", "See who yoinked what at our White Elephant party")}
        >
          <Icon slug="link" size={22} /> Share the recap
        </button>
      </div>
    </div>
  );
}

function SecretEnvelope({ secret }: { secret: SecretGiftDelivery }) {
  const [opened, setOpened] = useState(false);
  const isUrl = /^https?:\/\/\S+$/i.test(secret.note.trim());
  return (
    <motion.section
      className="card secret-envelope"
      initial={{ scale: 0.92, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
    >
      <div className="row wrap-gap" style={{ justifyContent: "space-between", width: "100%" }}>
        <div className="row">
          <Icon slug="wrapped-gift" size={48} />
          <div>
            <p className="eyebrow" style={{ margin: 0, color: "var(--gold)" }}>
              Private server-custody gift · only you can see this
            </p>
            <strong style={{ fontSize: 20 }}>
              {secret.fromName} tucked a real gift inside “{secret.giftTitle}”!
            </strong>
          </div>
        </div>
        {!opened && (
          <button
            className="btn btn-gold"
            onClick={() => {
              sfx.reveal();
              setOpened(true);
            }}
          >
            💌 Unseal my gift
          </button>
        )}
      </div>
      {opened && (
        <motion.div className="secret-reveal-box" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          {isUrl ? (
            <a href={secret.note.trim()} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm">
              Open gift link ↗
            </a>
          ) : (
            <p style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{secret.note}</p>
          )}
        </motion.div>
      )}
    </motion.section>
  );
}

function fmtDur(ms: number) {
  const m = Math.max(1, Math.round(ms / 60000));
  return `${m} min`;
}

export function RecapView({
  recap,
  meId,
  live,
  crowdFavoriteId,
  myVote,
  onVote,
}: {
  recap: Recap;
  meId?: string;
  live?: boolean;
  crowdFavoriteId?: string | null;
  myVote?: string | null;
  onVote?: (giftId: string) => void;
}) {
  const p = (id?: string) => recap.players.find((x) => x.id === id);
  const gifts = recap.gifts.slice().sort((a, b) => (p(a.holderId)?.order ?? 0) - (p(b.holderId)?.order ?? 0));
  return (
    <div className="recap">
      <header className="recap-head">
        <p className="eyebrow">
          Party {recap.code} · {recap.players.length} guests · {fmtDur(recap.durationMs)}
        </p>
        <h1 className="display recap-title">The Big Reveal</h1>
        <div className="recap-stats">
          <span className="pill">
            <Icon slug="wrapped-gift" size={18} /> {recap.gifts.length} gifts
          </span>
          <span className="pill">
            <Icon slug="ninja" size={18} /> {recap.totalSteals} yoinks
          </span>
          {recap.totalBlocks > 0 && (
            <span className="pill">
              <Icon slug="shield" size={18} /> {recap.totalBlocks} blocked
            </span>
          )}
          <span className="pill">
            <Icon slug="ice" size={18} /> {recap.gifts.filter((g) => g.frozen).length} frozen
          </span>
        </div>
      </header>

      <motion.section className="card story" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Icon slug="person-elf" size={64} />
        <div>
          <p className="eyebrow">Pip the elf's recap {recap.aiPowered ? "· via Netlify AI Gateway" : ""}</p>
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
                className={`card award tone-${a.tone ?? "gold"}`}
                initial={{ opacity: 0, y: 20, rotate: -1.5 }}
                animate={{ opacity: 1, y: 0, rotate: 0 }}
                transition={{ delay: 0.16 + i * 0.1, type: "spring" }}
              >
                <Icon slug={a.icon} size={54} />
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
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", marginBottom: 8 }}>
          <h2 className="eyebrow" style={{ margin: 0 }}>
            Who brought what
          </h2>
          {onVote && <span className="dim small">Tap 👑 to vote Crowd Favorite live</span>}
        </div>
        <ul className="brought-list">
          {gifts.map((g, i) => {
            const holder = p(g.holderId);
            const giver = p(g.broughtBy);
            const isFav = crowdFavoriteId === g.id && (g.votes ?? 0) > 0;
            const voted = myVote === g.id;
            return (
              <motion.li
                key={g.id}
                className={isFav ? "crowd-fav" : ""}
                initial={{ opacity: 0, x: -14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.3 + i * 0.05 }}
              >
                <Icon slug={g.icon} size={48} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row wrap-gap" style={{ gap: 6 }}>
                    <strong>{g.title}</strong>
                    {g.rarity && <span className={`rarity-pill r-${g.rarity.toLowerCase()}`}>{g.rarity}</span>}
                    {isFav && <span className="pill fav-pill">👑 Crowd Favorite</span>}
                  </div>
                  <div className="dim small">
                    from <span className="giver">{giver ? giver.name + (giver.id === meId ? " (you)" : "") : "?"}</span>{" "}
                    → went home with{" "}
                    <span className="holder">{holder ? holder.name + (holder.id === meId ? " (you)" : "") : "?"}</span>
                    {g.steals > 0 ? ` · yoinked ${g.steals}×` : ""}
                    {g.frozen ? " · frozen" : ""}
                  </div>
                </div>
                <Trail trail={g.trail ?? []} p={p} />
                {onVote && (
                  <button
                    className={`btn btn-sm vote-btn ${voted ? "voted" : ""}`}
                    onClick={() => onVote(g.id)}
                    aria-pressed={voted}
                    title="Vote Crowd Favorite"
                  >
                    👑 {g.votes ?? 0}
                  </button>
                )}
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
