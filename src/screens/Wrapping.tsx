import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRoom } from "./Room.tsx";
import { GiftBox } from "../ui/GiftBox.tsx";
import { Avatar, Icon, Modal, TimerRing, useNow } from "../ui/kit.tsx";
import { sfx, vibrate } from "../fx/sound.ts";
import { SURPRISE_GIFTS } from "../shared/content.ts";
import { searchIcons, suggestIcons, iconLabel } from "../shared/icons.ts";
import { LIMITS, PAPER_COLORS, PATTERNS, RIBBON_COLORS } from "../shared/rules.ts";
import type { WrapStyle } from "../shared/types.ts";

const PLACEHOLDERS = [
  "A singing bass fish",
  "Socks with your face on them",
  "A 1,000-piece puzzle of a cloud",
  "Artisanal pickle sampler",
  "Gently used bowling trophy",
  "Glow-in-the-dark toilet seat",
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
  const wrappedCount = room.players.filter((p) => p.wrapped).length;
  const all = wrappedCount === room.players.length;
  const total = room.settings.wrapSeconds * 1000;
  const showForm = me && (!me.wrapped || editing) && !all;

  return (
    <div className="wrapping">
      <div className="phase-head">
        <div>
          <p className="eyebrow">Step 1 of 2</p>
          <h1 className="display phase-title">{all ? "Every gift is under the tree!" : "Wrap a mystery gift"}</h1>
          <p className="muted">
            {all
              ? "The swap starts in a moment…"
              : "Nobody will know it's from you until the big reveal. Make it something people will fight over (or hilariously avoid)."}
          </p>
        </div>
        <TimerRing deadline={room.wrapDeadline} total={all ? 3200 : total} now={now} size={64} />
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
                <motion.div initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 14 }}>
                  <GiftBox wrap={state.you.myWrap.wrap} size={150} label="Your wrapped gift" />
                </motion.div>
                <h2 className="display" style={{ fontSize: 30, margin: "6px 0" }}>
                  Wrapped & under the tree
                </h2>
                <p className="muted">
                  You brought <strong>{state.you.myWrap.title}</strong>. Shh.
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
                    <motion.span key="y" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 400, damping: 14 }}>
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
            <button className="btn btn-sm" style={{ marginTop: 12, width: "100%" }} onClick={() => client.send({ t: "beginPlay" })}>
              Start now · elves wrap the rest
            </button>
          )}
        </section>
      </div>
    </div>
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
  initial: { title: string; icon: string; hint: string; wrap: WrapStyle } | null;
  onDone: (w: { title: string; icon: string; hint: string; wrap: WrapStyle }) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [hint, setHint] = useState(initial?.hint ?? "");
  const [icon, setIcon] = useState<string | null>(initial?.icon ?? null);
  const [wrap, setWrap] = useState<WrapStyle>(initial?.wrap ?? randomWrap());
  const [picker, setPicker] = useState(false);
  const [wrapping, setWrapping] = useState(false);
  const [ph] = useState(() => PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)]);
  const suggestions = useMemo(() => suggestIcons(title, 7), [title]);
  const shownIcon = icon ?? suggestions[0] ?? "wrapped-gift";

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
    setTimeout(() => onDone({ title: title.trim(), hint: hint.trim(), icon: icon ?? (suggestions[0] ? suggestions[0] : "auto"), wrap }), 650);
  }

  return (
    <form className="card wrap-form" onSubmit={submit}>
      <div className="wrap-preview">
        <div className="preview-stage">
          <AnimatePresence mode="wait">
            {!wrapping ? (
              <motion.div key="open" className="preview-inside" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.5, y: 30 }}>
                <Icon slug={shownIcon} size={88} alt={iconLabel(shownIcon)} />
              </motion.div>
            ) : (
              <motion.div key="wrapped" initial={{ scale: 0.3, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring" }}>
                <GiftBox wrap={wrap} size={130} />
              </motion.div>
            )}
          </AnimatePresence>
          {!wrapping && (
            <div className="preview-box">
              <GiftBox wrap={wrap} size={120} />
            </div>
          )}
        </div>
        <p className="dim small center">Only you can see what's inside</p>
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
            <button type="button" className="btn surprise-btn" onClick={surprise} title="Let the elves pick a gift" aria-label="Surprise me: let the elves pick a gift">
              🎲 <span className="hide-sm">Surprise me</span>
            </button>
          </div>
        </div>

        <div className="field">
          <span id="title-help">Looks like</span>
          <div className="icon-row">
            {[...new Set([shownIcon, ...suggestions])].slice(0, 7).map((s) => (
              <button
                type="button"
                key={s}
                className={`icon-opt ${s === shownIcon ? "on" : ""}`}
                onClick={() => setIcon(s)}
                aria-label={iconLabel(s)}
                aria-pressed={s === shownIcon}
              >
                <Icon slug={s} size={36} />
              </button>
            ))}
            <button type="button" className="icon-opt more" onClick={() => setPicker(true)} aria-label="Browse all icons">
              •••
            </button>
          </div>
        </div>

        <label className="field">
          <span>
            Shake hint <span className="dim small">· optional, people see it when they shake the box</span>
          </span>
          <input className="input" value={hint} maxLength={LIMITS.hint} onChange={(e) => setHint(e.target.value)} placeholder="Sloshes a little. Smells like pine." />
        </label>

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
                <GiftBox wrap={{ ...wrap, pattern: p }} size={46} bow={false} />
              </button>
            ))}
          </div>
          <div className="swatch-row" aria-label="Paper color">
            {PAPER_COLORS.map((c, i) => (
              <button
                type="button"
                key={c}
                className={`swatch ${wrap.paper === i ? "on" : ""}`}
                style={{ background: c }}
                onClick={() => setWrap({ ...wrap, paper: i })}
                aria-label={`Paper color ${i + 1}`}
                aria-pressed={wrap.paper === i}
              />
            ))}
            <span className="swatch-sep" />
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

        <button className="btn btn-primary btn-lg" type="submit" disabled={wrapping}>
          {title.trim() ? "Wrap it & put it under the tree" : "Surprise me, then wrap it"}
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
        <input className="input" placeholder="Search: mug, cat, guitar…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <div className="icon-grid">
        {list.map((s) => (
          <button type="button" key={s} className="icon-opt" onClick={() => onPick(s)} aria-label={iconLabel(s)} title={iconLabel(s)}>
            <Icon slug={s} size={40} />
          </button>
        ))}
        {list.length === 0 && <p className="dim">Nothing matches. Try another word.</p>}
      </div>
    </Modal>
  );
}
