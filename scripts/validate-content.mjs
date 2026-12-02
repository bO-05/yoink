#!/usr/bin/env node
// Validates src/shared/content.ts. Run: node scripts/validate-content.mjs
// (Node 24 strips the type-only import natively.)
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const C = await import(path.join(root, "src/shared/content.ts"));
const manifest = JSON.parse(readFileSync(path.join(here, "icon-manifest.json"), "utf8"));

const errors = [];
const err = (m) => errors.push(m);
const len = (s) => [...s].length;

// ---- icons
const { GIFT_ICONS, SURPRISE_GIFTS, BOT_PERSONAS, ELF_APPRAISALS_GENERIC, REACTIONS, PLAYER_AVATARS } = C;
if (GIFT_ICONS.length < 220 || GIFT_ICONS.length > 280) err(`GIFT_ICONS count ${GIFT_ICONS.length} not in 220..280`);
const slugs = new Set();
for (const ic of GIFT_ICONS) {
  if (slugs.has(ic.slug)) err(`duplicate slug ${ic.slug}`);
  slugs.add(ic.slug);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(ic.slug)) err(`bad slug ${ic.slug}`);
  if (!ic.label) err(`no label ${ic.slug}`);
  if (ic.keywords.length < 2 || ic.keywords.length > 6) err(`${ic.slug}: ${ic.keywords.length} keywords`);
  for (const k of ic.keywords) if (k !== k.toLowerCase()) err(`${ic.slug}: keyword not lowercase "${k}"`);
  if (!manifest[ic.slug]) err(`${ic.slug}: missing from icon-manifest.json`);
  if (!existsSync(path.join(root, "public/icons", `${ic.slug}.webp`))) err(`${ic.slug}: missing webp`);
}
for (const s of Object.keys(manifest)) if (!slugs.has(s)) err(`manifest has extra slug ${s}`);
const needIcon = (s, where) => { if (!slugs.has(s)) err(`${where}: unknown icon "${s}"`); };

// ---- gifts
if (SURPRISE_GIFTS.length < 170) err(`SURPRISE_GIFTS count ${SURPRISE_GIFTS.length} < 170`);
const titles = new Set();
const perIcon = {};
for (const g of SURPRISE_GIFTS) {
  const key = g.title.toLowerCase();
  if (titles.has(key)) err(`duplicate title "${g.title}"`);
  titles.add(key);
  if (len(g.title) > 36) err(`title > 36 (${len(g.title)}): ${g.title}`);
  if (/\.$/.test(g.title)) err(`title ends with period: ${g.title}`);
  if (len(g.hint) > 60) err(`hint > 60 (${len(g.hint)}): ${g.hint}`);
  if (len(g.appraisal) > 90) err(`appraisal > 90 (${len(g.appraisal)}): ${g.appraisal}`);
  needIcon(g.icon, `gift "${g.title}"`);
  perIcon[g.icon] = (perIcon[g.icon] ?? 0) + 1;
}
for (const [ic, n] of Object.entries(perIcon)) if (n > 3) err(`icon ${ic} used by ${n} gifts (> 3)`);

// ---- personas
if (BOT_PERSONAS.length !== 12) err(`BOT_PERSONAS count ${BOT_PERSONAS.length} != 12`);
const ids = new Set();
const kinds = ["open", "steal", "stolen", "frozen", "ownGift", "finale"];
for (const p of BOT_PERSONAS) {
  if (ids.has(p.id)) err(`duplicate persona id ${p.id}`);
  ids.add(p.id);
  needIcon(p.avatar, `persona ${p.id}`);
  if (!(p.greed >= 0.05 && p.greed <= 0.95)) err(`${p.id}: greed ${p.greed}`);
  if (len(p.tagline) > 40) err(`${p.id}: tagline > 40 (${len(p.tagline)})`);
  for (const k of kinds) {
    const arr = p.lines[k];
    if (!Array.isArray(arr) || arr.length < 6 || arr.length > 8) err(`${p.id}.${k}: ${arr?.length} lines`);
    for (const l of arr ?? []) {
      if (len(l) > 70) err(`${p.id}.${k} > 70 (${len(l)}): ${l}`);
      for (const ph of l.match(/\{[^}]*\}/g) ?? [])
        if (!["{gift}", "{victim}", "{thief}"].includes(ph)) err(`${p.id}.${k}: bad placeholder ${ph}`);
      if (k !== "steal" && l.includes("{victim}")) err(`${p.id}.${k}: {victim} outside steal`);
      if (k !== "stolen" && l.includes("{thief}")) err(`${p.id}.${k}: {thief} outside stolen`);
    }
  }
}
const greeds = BOT_PERSONAS.map((p) => p.greed);
if (Math.min(...greeds) > 0.1 || Math.max(...greeds) < 0.9) err("greed not spread across 0.05..0.95");

// ---- misc
if (ELF_APPRAISALS_GENERIC.length !== 40) err(`ELF_APPRAISALS_GENERIC count ${ELF_APPRAISALS_GENERIC.length} != 40`);
for (const a of ELF_APPRAISALS_GENERIC) if (len(a) > 90) err(`generic appraisal > 90: ${a}`);
if (new Set(ELF_APPRAISALS_GENERIC).size !== ELF_APPRAISALS_GENERIC.length) err("duplicate generic appraisal");
if (REACTIONS.length !== 8 || new Set(REACTIONS).size !== 8) err("REACTIONS must be 8 unique");
if (PLAYER_AVATARS.length !== 24 || new Set(PLAYER_AVATARS).size !== 24) err("PLAYER_AVATARS must be 24 unique");
for (const a of PLAYER_AVATARS) needIcon(a, "PLAYER_AVATARS");

if (errors.length) {
  console.error(`content: ${errors.length} problem(s)\n- ` + errors.join("\n- "));
  process.exit(1);
}
console.log(
  `content OK: ${GIFT_ICONS.length} icons, ${SURPRISE_GIFTS.length} gifts, ${BOT_PERSONAS.length} personas, ` +
    `${ELF_APPRAISALS_GENERIC.length} generic appraisals, ${REACTIONS.length} reactions, ${PLAYER_AVATARS.length} avatars`,
);
