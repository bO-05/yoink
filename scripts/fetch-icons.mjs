#!/usr/bin/env node
// Downloads Microsoft Fluent Emoji 3D PNGs listed in icon-manifest.json and
// converts them to 160x160 WebP files in public/icons/<slug>.webp.
// Usage: node scripts/fetch-icons.mjs   (skips files that already exist)
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outDir = path.join(root, "public", "icons");
const manifest = JSON.parse(await readFile(path.join(here, "icon-manifest.json"), "utf8"));
const CDN = "https://cdn.jsdelivr.net/gh/microsoft/fluentui-emoji@main/";
const CONCURRENCY = 8;
const RETRIES = 4;

await mkdir(outDir, { recursive: true });

const exists = (p) => access(p).then(() => true, () => false);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const url = (p) => CDN + p.split("/").map(encodeURIComponent).join("/");

async function fetchOne(slug, src) {
  const dest = path.join(outDir, `${slug}.webp`);
  if (await exists(dest)) return "skip";
  let lastErr;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const res = await fetch(url(src));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const webp = await sharp(buf)
        .resize(160, 160, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 82, alphaQuality: 100 })
        .toBuffer();
      await writeFile(dest, webp);
      return "ok";
    } catch (err) {
      lastErr = err;
      await sleep(400 * attempt);
    }
  }
  throw new Error(`${slug}: ${lastErr?.message ?? lastErr}`);
}

const entries = Object.entries(manifest);
const stats = { ok: 0, skip: 0, fail: 0 };
const failures = [];
let i = 0;
async function worker() {
  while (i < entries.length) {
    const [slug, src] = entries[i++];
    try {
      stats[await fetchOne(slug, src)]++;
    } catch (err) {
      stats.fail++;
      failures.push(err.message);
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(`icons: ${stats.ok} downloaded, ${stats.skip} skipped, ${stats.fail} failed (of ${entries.length})`);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
