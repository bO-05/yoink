// Renders a crisp, overflow-proof shareable Party Recap Poster PNG on an HTML5 Canvas.
// Dynamically measures Pip's recap height, award rows, and all gift rows so text NEVER overlaps!
import type { Recap } from "../shared/types.ts";

function measureWrappedLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawWrappedLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lh: number,
  maxLines?: number,
) {
  const shown = maxLines ? lines.slice(0, maxLines) : lines;
  shown.forEach((l, i) => {
    const out = maxLines && i === maxLines - 1 && lines.length > maxLines ? `${l.slice(0, -1)}…` : l;
    ctx.fillText(out, x, y + i * lh);
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export async function downloadPoster(recap: Recap): Promise<void> {
  const W = 1200;
  const probe = document.createElement("canvas").getContext("2d")!;

  // 1. Pre-measure Pip's story box height dynamically so it NEVER overflows onto awards
  probe.font = "500 26px system-ui, -apple-system, sans-serif";
  const storyText = recap.story || "Friendships were tested. Most survived.";
  const storyLines = measureWrappedLines(probe, storyText, W - 224);
  const storyLH = 36;
  const storyH = Math.max(150, 82 + storyLines.length * storyLH + 28);

  // 2. Pre-measure awards grid height
  const awards = recap.awards.slice(0, 4);
  const cols = Math.min(2, Math.max(1, awards.length));
  const aw = (W - 152 - 20 * (cols - 1)) / cols;
  const ah = 158;
  const awardsRows = awards.length ? Math.ceil(awards.length / cols) : 0;
  const awardsH = awardsRows ? awardsRows * (ah + 18) + 26 : 0;

  // 3. Pre-measure gift list height (fit up to 10 gifts cleanly with generous footer padding)
  const shownGifts = recap.gifts.slice(0, 10);
  const giftsH = 44 + shownGifts.length * 76;

  // Dynamic total height — guaranteed zero collisions!
  const H = Math.max(1360, 296 + storyH + 28 + awardsH + giftsH + 120);

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;

  // Rich evergreen hearth gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#132922");
  bg.addColorStop(0.5, "#0d1d18");
  bg.addColorStop(1, "#08120e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Warm ambient glows
  const g1 = ctx.createRadialGradient(220, 140, 20, 220, 140, 480);
  g1.addColorStop(0, "rgba(255, 166, 77, 0.25)");
  g1.addColorStop(1, "rgba(255, 166, 77, 0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(980, 220, 20, 980, 220, 440);
  g2.addColorStop(0, "rgba(255, 77, 87, 0.2)");
  g2.addColorStop(1, "rgba(255, 77, 87, 0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Outer gold frame
  ctx.strokeStyle = "rgba(255, 209, 102, 0.35)";
  ctx.lineWidth = 3;
  roundRect(ctx, 36, 36, W - 72, H - 72, 34);
  ctx.stroke();

  // Header
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd166";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(`YOINK! WHITE ELEPHANT · PARTY ${recap.code}`, W / 2, 104);

  ctx.fillStyle = "#fff8ec";
  ctx.font = "900 84px system-ui, -apple-system, sans-serif";
  ctx.fillText("The Big Reveal", W / 2, 198);

  ctx.fillStyle = "#c9d3cc";
  ctx.font = "600 25px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${recap.players.length} guests  ·  ${recap.gifts.length} gifts  ·  ${recap.totalSteals} yoinks${recap.totalBlocks ? `  ·  ${recap.totalBlocks} blocked duels` : ""}`,
    W / 2,
    252,
  );

  // Story box (exact measured height)
  let y = 296;
  ctx.fillStyle = "rgba(20, 42, 34, 0.92)";
  ctx.strokeStyle = "rgba(255, 209, 102, 0.35)";
  ctx.lineWidth = 2;
  roundRect(ctx, 76, y, W - 152, storyH, 24);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#ffd166";
  ctx.font = "800 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("PIP THE ELF'S RECAP", 112, y + 46);
  ctx.fillStyle = "#fff8ec";
  ctx.font = "500 26px system-ui, -apple-system, sans-serif";
  drawWrappedLines(ctx, storyLines, 112, y + 90, storyLH);

  y += storyH + 28;

  // Awards grid
  if (awards.length) {
    awards.forEach((a, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const ax = 76 + col * (aw + 20);
      const ay = y + row * (ah + 18);
      ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
      ctx.strokeStyle = a.tone === "gold" ? "rgba(255, 209, 102, 0.5)" : "rgba(255, 255, 255, 0.16)";
      roundRect(ctx, ax, ay, aw, ah, 20);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffd166";
      ctx.font = "800 25px system-ui, -apple-system, sans-serif";
      ctx.fillText(a.title, ax + 24, ay + 46);
      ctx.fillStyle = "#d6dfd8";
      ctx.font = "500 20px system-ui, -apple-system, sans-serif";
      const bl = measureWrappedLines(ctx, a.blurb, aw - 48);
      drawWrappedLines(ctx, bl, ax + 24, ay + 82, 27, 3);
    });
    y += awardsH;
  }

  // Who brought what
  ctx.fillStyle = "#92a89e";
  ctx.font = "800 18px system-ui, -apple-system, sans-serif";
  ctx.fillText("WHO BROUGHT WHAT", 76, y + 10);
  y += 32;

  const pName = (id?: string) => recap.players.find((p) => p.id === id)?.name ?? "?";
  for (const g of shownGifts) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    roundRect(ctx, 76, y, W - 152, 66, 14);
    ctx.fill();
    ctx.fillStyle = "#fff8ec";
    ctx.font = "700 22px system-ui, -apple-system, sans-serif";
    ctx.fillText(g.title ?? "Mystery Gift", 100, y + 30);
    ctx.fillStyle = "#c9d3cc";
    ctx.font = "500 18px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `from ${pName(g.broughtBy)}  →  went home with ${pName(g.holderId)}${g.steals ? `  ·  yoinked ${g.steals}×` : ""}${g.frozen ? "  ·  FROZEN" : ""}`,
      100,
      y + 55,
    );
    y += 76;
  }

  // Footer (guaranteed >= 56px below last gift row!)
  ctx.textAlign = "center";
  ctx.fillStyle = "#92a89e";
  ctx.font = "600 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("Played live at yoink-party.netlify.app  ·  Powered by Netlify Server", W / 2, H - 62);

  const url = c.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = `yoink-party-${recap.code}.png`;
  a.click();
}
