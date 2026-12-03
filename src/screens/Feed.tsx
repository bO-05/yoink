import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRoom } from "./Room.tsx";
import { Avatar, Icon } from "../ui/kit.tsx";
import type { FeedItem } from "../shared/types.ts";

const KIND_ICON: Record<FeedItem["kind"], string> = {
  join: "waving-hand",
  leave: "door",
  open: "wrapped-gift",
  steal: "ninja",
  block: "shield",
  frozen: "ice",
  swap: "shuffle-tracks-button",
  keep: "locked",
  say: "speech-balloon",
  system: "bell",
  timeout: "hourglass-done",
};

export function Feed({ compact }: { compact?: boolean }) {
  const { room, player } = useRoom();
  const [expanded, setExpanded] = useState(false);
  const items = room.feed.slice(compact ? -6 : -30).reverse();
  const latest = items[0];
  return (
    <section className={`feed card ${compact ? "compact" : ""} ${expanded ? "mobile-open" : ""}`} aria-label="Party feed">
      <div className="feed-header-row">
        <h2 className="eyebrow" style={{ margin: 0 }}>
          Live feed
        </h2>
        <button
          type="button"
          className="link-btn show-mobile-only"
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? "Collapse" : `All (${items.length})`}
        </button>
      </div>
      {latest && !expanded && (
        <div className="feed-latest-mobile show-mobile-only">
          <Icon slug={KIND_ICON[latest.kind]} size={20} />
          <span className="ellipsis">{latest.text}</span>
        </div>
      )}
      <ol className="feed-list">
        <AnimatePresence initial={false}>
          {items.map((f) => {
            const actor = player(f.actor);
            if (f.kind === "say" && actor) {
              return (
                <motion.li
                  key={f.id}
                  className="feed-say"
                  layout
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                >
                  <Avatar player={actor} size={28} />
                  <div className="bubble">
                    <span className="dim small">{actor.name}</span>
                    <span>{f.text}</span>
                  </div>
                </motion.li>
              );
            }
            return (
              <motion.li
                key={f.id}
                className={`feed-item k-${f.kind}`}
                layout
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
              >
                <Icon slug={KIND_ICON[f.kind]} size={22} />
                <span>{f.text}</span>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </section>
  );
}
