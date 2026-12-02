// Renders a crisp 1200x1500 shareable Party Recap Poster PNG on an HTML5 Canvas.
import type { Recap } from "../shared/types.ts";

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number): number {
  const words = text.split(" ");
  let line = "";
  let cy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, cy);
      line = w;
      cy += lh;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, cy);
    cy += lh;
  }
  return cy;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export async function downloadPoster(recap: Recap): Promise<void> {
  const W = 1200;
  const H = 1520;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;

  // Rich evergreen hearth gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#132922");
  bg.addColorStop(0.5, "#0d1d18");
  bg.addColorStop(1, "#09120f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Warm ambient glows
  const g1 = ctx.createRadialGradient(220, 140, 20, 220, 140, 480);
  g1.addColorStop(0, "rgba(255, 166, 77, 0.25)");
  g1.addColorStop(1, "rgba(255, 166, 77, 0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(980, 220, 20, 980, 220, 440);
  g2.addColorStop(0, "rgba(255, 77, 77, 0.2)");
  g2.addColorStop(1, "rgba(255, 77, 77, 0)");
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

  ctx.fillStyle = "#fdf6e9";
  ctx.font = "900 84px system-ui, -apple-system, sans-serif";
  ctx.fillText("The Big Reveal", W / 2, 198);

  ctx.fillStyle = "#c9d3cc";
  ctx.font = "600 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${recap.players.length} guests  ·  ${recap.gifts.length} gifts  ·  ${recap.totalSteals} yoinks${recap.totalBlocks ? `  ·  ${recap.totalBlocks} blocked duels` : ""}`,
    W / 2,
    252,
  );

  // Story box
  let y = 296;
  ctx.fillStyle = "rgba(24, 46, 38, 0.9)";
  ctx.strokeStyle = "rgba(255, 209, 102, 0.3)";
  ctx.lineWidth = 2;
  roundRect(ctx, 76, y, W - 152, 230, 24);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#ffd166";
  ctx.font = "800 18px system-ui, -apple-system, sans-serif";
  ctx.fillText("PIP THE ELF'S RECAP", 112, y + 46);
  ctx.fillStyle = "#fdf6e9";
  ctx.font = "500 27px system-ui, -apple-system, sans-serif";
  wrapText(ctx, recap.story || "Friendships were tested. Most survived.", 112, y + 90, W - 224, 38);

  // Awards grid
  y += 264;
  const awards = recap.awards.slice(0, 4);
  const cols = Math.min(2, Math.max(1, awards.length));
  const aw = (W - 152 - 20 * (cols - 1)) / cols;
  const ah = 152;
  awards.forEach((a, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ax = 76 + col * (aw + 20);
    const ay = y + row * (ah + 18);
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.strokeStyle = a.tone === "gold" ? "rgba(255, 209, 102, 0.5)" : "rgba(255, 255, 255, 0.14)";
    roundRect(ctx, ax, ay, aw, ah, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.font = "800 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(a.title, ax + 24, ay + 46);
    ctx.fillStyle = "#c9d3cc";
    ctx.font = "500 21px system-ui, -apple-system, sans-serif";
    wrapText(ctx, a.blurb, ax + 24, ay + 84, aw - 48, 28);
  });

  // Who brought what
  y += Math.ceil(awards.length / cols) * (ah + 18) + 28;
  ctx.fillStyle = "#8fa198";
  ctx.font = "800 18px system-ui, -apple-system, sans-serif";
  ctx.fillText("WHO BROUGHT WHAT", 76, y);
  y += 24;

  const pName = (id?: string) => recap.players.find((p) => p.id === id)?.name ?? "?";
  const maxRows = Math.min(recap.gifts.length, 7);
  for (let i = 0; i < maxRows; i++) {
    const g = recap.gifts[i];
    ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
    roundRect(ctx, 76, y, W - 152, 64, 14);
    ctx.fill();
    ctx.fillStyle = "#fdf6e9";
    ctx.font = "700 23px system-ui, -apple-system, sans-serif";
    ctx.fillText(g.title ?? "Mystery Gift", 100, y + 30);
    ctx.fillStyle = "#c9d3cc";
    ctx.font = "500 18px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `from ${pName(g.broughtBy)}  →  went home with ${pName(g.holderId)}${g.steals ? `  ·  yoinked ${g.steals}×` : ""}${g.frozen ? "  ·  FROZEN" : ""}`,
      100,
      y + 54,
    );
    y += 74;
  }

  // Footer
  ctx.textAlign = "center";
  ctx.fillStyle = "#8fa198";
  ctx.font = "600 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("Played live at yoink-party.netlify.app  ·  Powered by Netlify Server", W / 2, H - 64);

  const url = c.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = `yoink-party-${recap.code}.png`;
  a.click();
}
