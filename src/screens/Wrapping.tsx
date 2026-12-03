import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { hasWebGL } from "../scene3d/materials.ts";
const GiftPreview3D = lazy(() => import("../scene3d/GiftPreview3D.tsx"));
import { AnimatePresence, motion } from "motion/react";
import { useRoom } from "./Room.tsx";
import { GiftBox } from "../ui/GiftBox.tsx";
import { Avatar, Icon, Modal, TimerRing, useNow } from "../ui/kit.tsx";
import { sfx, vibrate } from "../fx/sound.ts";
import { PLAYER_AVATARS, SURPRISE_GIFTS } from "../shared/content.ts";
import { FEATURED_ICONS, iconLabel, searchIcons, suggestIcons } from "../shared/icons.ts";
import { LIMITS, PAPER_COLORS, PATTERNS, RIBBON_COLORS } from "../shared/rules.ts";
import type { WrapStyle } from "../shared/types.ts";

const PLACEHOLDERS = [
  "A singing bass fish",
  "Socks with your face on them",
  "A 1,000-piece puzzle of a cloud",
  "Artisanal pickle sampler",
  "Gently used bowling trophy",
  "Gold-plated mechanical keyboard",
  "A llama-shaped waffle maker",
];

const PATTERN_LABEL: Record<string, string> = {
  stripes: "Stripes",
  dots: "Polka",
  plaid: "Plaid",
  stars: "Stars",
  candy: "Candy cane",
  zigzag: "Zigzag",
  snow: "Snowfall",
  kraft: "Kraft",
};

export function Wrapping() {
  const { room, me, client, isHost, state } = useRoom();
  const now = useNow(client);
  const [editing, setEditing] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const wrappedCount = room.players.filter((p) => p.wrapped).length;
  const all = wrappedCount === room.players.length;
  const total = room.settings.wrapSeconds * 1000;
  const showForm = me && (!me.wrapped || editing) && !all;

  return (
    <div className="wrapping">
      <div className="phase-head">
        <div>
          <div className="row wrap-gap" style={{ gap: 8 }}>
            <p className="eyebrow" style={{ margin: 0 }}>
              Step 1 of 2
            </p>
            {me && (
              <button
                type="button"
                className="pill rename-chip"
                onClick={() => setProfileOpen(true)}
                title="Change your name or avatar"
              >
                <Avatar player={me} size={20} ring={false} />
                <span>Playing as <strong>{me.name}</strong></span>
                <span className="dim">✎</span>
              </button>
            )}
          </div>
          <h1 className="display phase-title">{all ? "Every gift is under the tree!" : "Wrap a mystery gift"}</h1>
          <p className="muted">
            {all
              ? "The swap starts in a moment…"
              : "Nobody knows it's from you until the Big Reveal. Make it something people will fight over in a tug-of-war!"}
          </p>
        </div>
        <TimerRing deadline={room.wrapDeadline} total={all ? 2000 : total} now={now} size={64} />
      </div>

      <div className="wrap-layout">
        {showForm ? (
          <WrapForm
            initial={state.you.myWrap}
            onDone={(w) => {
              client.send({ t: "wrap", ...w });
              client.rememberWrap(w);
              setEditing(false);
              sfx.pop();
              vibrate(30);
            }}
          />
        ) : (
          <section className="card wrapped-done">
            {me && state.you.myWrap ? (
              <>
                <motion.div
                  initial={{ scale: 0.4, rotate: -20 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 14 }}
                >
                  <GiftBox wrap={state.you.myWrap.wrap} size={150} label="Your wrapped gift" />
                </motion.div>
                <h2 className="display" style={{ fontSize: 30, margin: "6px 0" }}>
                  Wrapped & under the tree
                </h2>
                <p className="muted">
                  You brought <strong>{state.you.myWrap.title}</strong>.
                  {state.you.myWrap.secret ? " Real gift link sealed on the server 💌" : " Shh."}
                </p>
                {!all && (
                  <button className="btn btn-sm" onClick={() => setEditing(true)}>
                    Change my gift
                  </button>
                )}
              </>
            ) : (
              <>
                <Icon slug="christmas-tree" size={120} />
                <p className="muted">{me ? "Wrapping…" : "You're watching this round. Gifts are being wrapped!"}</p>
              </>
            )}
          </section>
        )}

        <section className="card tree-card" aria-label="Who has wrapped">
          <p className="eyebrow">
            Under the tree · {wrappedCount}/{room.players.length}
          </p>
          <ul className="tree-list">
            {room.players.map((p) => (
              <li key={p.id} className={p.wrapped ? "done" : ""}>
                <Avatar player={p} size={36} />
                <span className="grow">{p.name}</span>
                <AnimatePresence mode="wait">
                  {p.wrapped ? (
                    <motion.span
                      key="y"
                      initial={{ scale: 0, rotate: -40 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: "spring", stiffness: 400, damping: 14 }}
                    >
                      <Icon slug="wrapped-gift" size={30} alt="wrapped" />
                    </motion.span>
                  ) : (
                    <motion.span key="n" className="dots-typing" aria-label="still wrapping">
                      <i />
                      <i />
                      <i />
                    </motion.span>
                  )}
                </AnimatePresence>
              </li>
            ))}
          </ul>
          {isHost && !all && (
            <button
              className="btn btn-sm"
              style={{ marginTop: 12, width: "100%" }}
              onClick={() => client.send({ t: "beginPlay" })}
            >
              Start now · elves wrap the rest
            </button>
          )}
        </section>
      </div>

      {me && (
        <RenameModal
          open={profileOpen}
          current={me}
          onClose={() => setProfileOpen(false)}
          onSave={(name, avatar) => {
            client.send({ t: "rename", name, avatar });
            setProfileOpen(false);
          }}
        />
      )}
    </div>
  );
}

function RenameModal({
  open,
  current,
  onClose,
  onSave,
}: {
  open: boolean;
  current: { name: string; avatar: string };
  onClose: () => void;
  onSave: (name: string, avatar: string) => void;
}) {
  const [name, setName] = useState(current.name);
  const [avatar, setAvatar] = useState(current.avatar);
  useEffect(() => {
    if (open) {
      setName(current.name);
      setAvatar(current.avatar);
    }
  }, [open, current.name, current.avatar]);
  return (
    <Modal open={open} onClose={onClose} label="Change your name or look">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name.trim(), avatar);
        }}
      >
        <h2 className="display" style={{ fontSize: 30, margin: 0 }}>
          Customize your look
        </h2>
        <label className="field">
          Your name
          <input className="input" value={name} maxLength={LIMITS.name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <div className="avatar-grid">
          {PLAYER_AVATARS.map((a) => (
            <button
              type="button"
              key={a}
              className={`avatar-opt ${a === avatar ? "on" : ""}`}
              onClick={() => setAvatar(a)}
              aria-label={a.replace(/-/g, " ")}
            >
              <Icon slug={a} size={36} />
            </button>
          ))}
        </div>
        <button className="btn btn-primary" type="submit">
          Save
        </button>
      </form>
    </Modal>
  );
}

function randomWrap(): WrapStyle {
  return {
    pattern: PATTERNS[Math.floor(Math.random() * PATTERNS.length)],
    paper: Math.floor(Math.random() * PAPER_COLORS.length),
    ribbon: Math.floor(Math.random() * RIBBON_COLORS.length),
  };
}

function WrapForm({
  initial,
  onDone,
}: {
  initial: { title: string; icon: string; hint: string; wrap: WrapStyle; secret?: string } | null;
  onDone: (w: { title: string; icon: string; hint: string; wrap: WrapStyle; secret?: string }) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [hint, setHint] = useState(initial?.hint ?? "");
  const [secret, setSecret] = useState(initial?.secret ?? "");
  const [showSecret, setShowSecret] = useState(!!initial?.secret);
  // On phones, keep optional extras (hint, paper swatches, secret link) 1 tap away so the whole wrap form fits on one screen!
  const [showExtras, setShowExtras] = useState(() => window.innerWidth > 640);
  const [icon, setIcon] = useState<string | null>(initial?.icon ?? null);
  const [wrap, setWrap] = useState<WrapStyle>(initial?.wrap ?? randomWrap());
  const [picker, setPicker] = useState(false);
  const [wrapping, setWrapping] = useState(false);
  const [webgl] = useState(() => hasWebGL());
  const [ph] = useState(() => PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)]);

  const suggestions = useMemo(() => suggestIcons(title, 6), [title]);
  const shownIcon = icon ?? suggestions[0] ?? "wrapped-gift";
  // 5 inline suggestions + "•••" = crisp 6-item single row even on 390px phones!
  const inlineIcons = useMemo(
    () => [...new Set([shownIcon, ...suggestions, ...FEATURED_ICONS])].slice(0, 5),
    [shownIcon, suggestions],
  );

  function surprise() {
    const g = SURPRISE_GIFTS[Math.floor(Math.random() * SURPRISE_GIFTS.length)];
    setTitle(g.title);
    setHint(g.hint);
    setIcon(g.icon);
    setWrap(randomWrap());
    sfx.shake();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      surprise();
      return;
    }
    setWrapping(true);
    sfx.rip();
    setTimeout(
      () =>
        onDone({
          title: title.trim(),
          hint: hint.trim(),
          secret: secret.trim() || undefined,
          icon: icon ?? (suggestions[0] ? suggestions[0] : "auto"),
          wrap,
        }),
      550,
    );
  }

  return (
    <form className="card wrap-form" onSubmit={submit}>
      <div className="wrap-preview">
        <div className="preview-stage">
          <div className="preview-rays" aria-hidden />
          {webgl ? (
            <Suspense fallback={<GiftBox wrap={wrap} size={136} lid={wrapping ? 0 : 0.72} />}>
              <GiftPreview3D wrap={wrap} icon={shownIcon} wrapping={wrapping} />
            </Suspense>
          ) : (
            <>
              <motion.div
                className="preview-peek-item"
                animate={wrapping ? { y: 34, scale: 0.4, opacity: 0 } : { y: [0, -5, 0], scale: 1, opacity: 1 }}
                transition={
                  wrapping ? { duration: 0.3 } : { y: { duration: 2.4, repeat: Infinity, ease: "easeInOut" } }
                }
              >
                <Icon slug={shownIcon} size={80} alt={iconLabel(shownIcon)} />
              </motion.div>
              <div className="preview-box">
                <GiftBox wrap={wrap} size={136} lid={wrapping ? 0 : 0.72} />
              </div>
            </>
          )}
        </div>
        <p className="dim small center">{webgl ? "Drag to spin 360° · seals on wrap" : "Lid shuts tight on wrap"}</p>
      </div>

      <div className="wrap-fields">
        <div className="field">
          <label htmlFor="gift-title" className="row" style={{ justifyContent: "space-between" }}>
            <span>What's in the box?</span>
            <span className={`dim small mono ${title.length >= LIMITS.giftTitle ? "warn" : ""}`} aria-live="polite">
              {title.length}/{LIMITS.giftTitle}
            </span>
          </label>
          <div className="row">
            <input
              id="gift-title"
              className="input"
              value={title}
              maxLength={LIMITS.giftTitle}
              onChange={(e) => {
                setTitle(e.target.value);
                if (icon && !initial) setIcon(null);
              }}
              placeholder={ph}
              autoFocus
            />
            <button
              type="button"
              className="btn surprise-btn"
              onClick={surprise}
              title="Let the elves pick a gift"
              aria-label="Surprise me: let the elves pick a gift"
            >
              🎲 <span className="hide-sm">Surprise me</span>
            </button>
          </div>
        </div>

        <div className="field">
          <span>Looks like</span>
          <div className="icon-row">
            {inlineIcons.map((s) => (
              <button
                type="button"
                key={s}
                className={`icon-opt ${s === shownIcon ? "on" : ""}`}
                onClick={() => {
                  setIcon(s);
                  sfx.tap();
                }}
                aria-label={iconLabel(s)}
                aria-pressed={s === shownIcon}
                title={iconLabel(s)}
              >
                <Icon slug={s} size={36} />
              </button>
            ))}
            <button
              type="button"
              className="icon-opt more"
              onClick={() => setPicker(true)}
              aria-label="Browse all 280 icons"
              title="Browse all 280 icons"
            >
              •••
            </button>
          </div>
        </div>

        {!showExtras && (
          <button
            type="button"
            className="btn btn-sm btn-ghost extras-toggle"
            onClick={() => setShowExtras(true)}
          >
            🎨 Customize paper, shake hint or real gift link
          </button>
        )}

        {showExtras && (
          <>
        <label className="field">
          <span>
            Shake hint <span className="dim small">· optional, shown when people shake the box</span>
          </span>
          <input
            className="input"
            value={hint}
            maxLength={LIMITS.hint}
            onChange={(e) => setHint(e.target.value)}
            placeholder="Sloshes a little. Smells like pine."
          />
        </label>

        <div className="secret-toggle-wrap">
          {!showSecret ? (
            <button type="button" className="link-btn" onClick={() => setShowSecret(true)}>
              💌 Attach a real gift link or secret IOU (optional — sealed on server until Reveal)
            </button>
          ) : (
            <label className="field secret-box">
              <span>
                💌 Real gift link or secret IOU{" "}
                <span className="dim small">· ONLY the final winner sees this at the Reveal</span>
              </span>
              <input
                className="input"
                value={secret}
                maxLength={LIMITS.secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="https://... or 'IOU: Coffee on me all week!'"
              />
            </label>
          )}
        </div>

        <div className="field">
          <span>Wrapping paper</span>
          <div className="paper-row">
            {PATTERNS.map((p) => (
              <button
                type="button"
                key={p}
                className={`paper-opt ${wrap.pattern === p ? "on" : ""}`}
                onClick={() => setWrap({ ...wrap, pattern: p })}
                aria-label={PATTERN_LABEL[p]}
                aria-pressed={wrap.pattern === p}
                title={PATTERN_LABEL[p]}
              >
                <GiftBox wrap={{ ...wrap, pattern: p }} size={44} bow={false} />
              </button>
            ))}
          </div>
          <div className="swatch-groups">
            <div className={`swatch-group ${wrap.pattern === "kraft" ? "muted-swatches" : ""}`}>
              <span className="dim small">
                Paper color{wrap.pattern === "kraft" ? " (natural kraft)" : ""}
              </span>
              <div className="swatch-row" aria-label="Paper color">
                {PAPER_COLORS.map((c, i) => (
                  <button
                    type="button"
                    key={c}
                    disabled={wrap.pattern === "kraft"}
                    className={`swatch ${wrap.paper === i && wrap.pattern !== "kraft" ? "on" : ""}`}
                    style={{ background: c }}
                    onClick={() => setWrap({ ...wrap, paper: i })}
                    aria-label={`Paper color ${i + 1}`}
                    aria-pressed={wrap.paper === i && wrap.pattern !== "kraft"}
                  />
                ))}
              </div>
            </div>
            <div className="swatch-group">
              <span className="dim small">Ribbon color</span>
              <div className="swatch-row" aria-label="Ribbon color">
                {RIBBON_COLORS.map((c, i) => (
                  <button
                    type="button"
                    key={c}
                    className={`swatch ribbon ${wrap.ribbon === i ? "on" : ""}`}
                    style={{ background: c }}
                    onClick={() => setWrap({ ...wrap, ribbon: i })}
                    aria-label={`Ribbon color ${i + 1}`}
                    aria-pressed={wrap.ribbon === i}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
          </>
        )}

        <button className="btn btn-primary btn-lg" type="submit" disabled={wrapping}>
          {title.trim() ? "Wrap it & put it under the tree" : "Pick a surprise gift for me 🎲"}
        </button>
      </div>

      <IconPicker
        open={picker}
        onClose={() => setPicker(false)}
        onPick={(s) => {
          setIcon(s);
          setPicker(false);
        }}
      />
    </form>
  );
}

function IconPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (s: string) => void }) {
  const [q, setQ] = useState("");
  useEffect(() => {
    if (open) setQ("");
  }, [open]);
  const list = useMemo(() => searchIcons(q, 400), [q]);
  return (
    <Modal open={open} onClose={onClose} label="Pick an icon">
      <div className="row" style={{ marginBottom: 12 }}>
        <input
          className="input"
          placeholder="Search 280 icons: mug, cat, guitar, keyboard…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <div className="icon-grid">
        {list.map((s) => (
          <button
            type="button"
            key={s}
            className="icon-opt"
            onClick={() => onPick(s)}
            aria-label={iconLabel(s)}
            title={iconLabel(s)}
          >
            <Icon slug={s} size={40} />
          </button>
        ))}
        {list.length === 0 && <p className="dim">Nothing matches. Try another word.</p>}
      </div>
    </Modal>
  );
}
