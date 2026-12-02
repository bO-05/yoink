import { GIFT_ICONS } from "./content.ts";

const STOP = new Set(["a", "an", "the", "of", "and", "with", "for", "my", "your", "set", "very", "mini", "giant", "big", "tiny", "little", "pack", "box"]);

/** Always-delightful starter icons so the inline bar never looks empty. */
export const FEATURED_ICONS = ["wrapped-gift", "hot-beverage", "teddy-bear", "socks", "cookie", "candle", "sparkles"];

function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

const stem = (w: string) => w.replace(/(ies)$/, "y").replace(/(es|s)$/, "");

/** Rank icons for a free-text gift title. Returns slugs, best first. */
export function suggestIcons(title: string, limit = 8): string[] {
  const ws = words(title).map(stem);
  if (ws.length === 0) return [];
  const scored: { slug: string; score: number }[] = [];
  for (const icon of GIFT_ICONS) {
    const label = words(icon.label).map(stem);
    const kws = icon.keywords.flatMap((k) => words(k)).map(stem);
    let score = 0;
    for (const w of ws) {
      if (label.includes(w)) score += 3;
      else if (kws.includes(w)) score += 2;
      else if (w.length >= 4 && (label.some((l) => l.startsWith(w) || w.startsWith(l)) || kws.some((k) => k.startsWith(w)))) score += 1;
    }
    if (score > 0) scored.push({ slug: icon.slug, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.slug);
}

export function searchIcons(q: string, limit = 60): string[] {
  const query = q.trim().toLowerCase();
  if (!query) return GIFT_ICONS.slice(0, limit).map((i) => i.slug);
  const hits = GIFT_ICONS.filter(
    (i) => i.label.toLowerCase().includes(query) || i.keywords.some((k) => k.includes(query)),
  );
  return hits.slice(0, limit).map((i) => i.slug);
}

export const ICON_SLUGS = new Set(GIFT_ICONS.map((i) => i.slug));
export const iconLabel = (slug: string) => GIFT_ICONS.find((i) => i.slug === slug)?.label ?? slug;
