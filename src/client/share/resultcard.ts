// The picture for a share card (agentfloor.works/r/<id>): 1200 × 630 JPEG, drawn in the browser in the
// office's warm style. X and Telegram show it when the link is posted.
import { TEAM } from "../../shared/team";
import { CARD_LABEL, withArticle, type CardKind } from "../../shared/rewards";
import { cover, face, lines, loadImage } from "./ogcard";

const W = 1200;
const H = 630;
const ACCENT: Record<CardKind, string> = { site: "#2563EB", app: "#7C3AED", game: "#DC2626", poster: "#D97706", kit: "#059669", wrapped: "#E8960C" };

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/** The right side: the poster itself, or a small drawing of what it is. */
function art(ctx: CanvasRenderingContext2D, kind: CardKind, accent: string, pic: HTMLImageElement | null) {
  const x = 700, y = 78, w = 430, h = 474;
  ctx.save();
  ctx.shadowColor = "rgba(60,45,20,0.18)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 14;
  rr(ctx, x - 12, y - 12, w + 24, h + 24, 28, "#FFFFFF");
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.clip();
  if (pic) {
    cover(ctx, pic, x, y, w, h);
    ctx.restore();
    return;
  }
  rr(ctx, x, y, w, h, 0, "#FBF8F2");
  if (kind === "site" || kind === "app") {
    // a browser window with a page in it
    rr(ctx, x, y, w, 46, 0, "#EDE6DA");
    ["#F87171", "#FBBF24", "#34D399"].forEach((c, i) => rr(ctx, x + 20 + i * 22, y + 16, 14, 14, 7, c));
    rr(ctx, x + 96, y + 12, w - 120, 22, 11, "#FFFFFF");
    if (kind === "site") {
      rr(ctx, x + 28, y + 76, w - 56, 150, 16, accent);
      rr(ctx, x + 52, y + 112, 220, 24, 8, "rgba(255,255,255,0.9)");
      rr(ctx, x + 52, y + 148, 160, 16, 6, "rgba(255,255,255,0.6)");
      rr(ctx, x + 52, y + 182, 110, 28, 14, "#FFFFFF");
      for (let i = 0; i < 3; i++) {
        rr(ctx, x + 28 + i * 128, y + 248, 118, 92, 12, "#FFFFFF");
        rr(ctx, x + 40 + i * 128, y + 262, 40, 40, 10, i === 1 ? "#FDE68A" : i === 2 ? "#BBF7D0" : "#BFDBFE");
        rr(ctx, x + 40 + i * 128, y + 312, 80, 10, 5, "#E5DED2");
      }
      for (let i = 0; i < 3; i++) rr(ctx, x + 28, y + 364 + i * 26, w - 56 - i * 70, 12, 6, "#E5DED2");
    } else {
      rr(ctx, x, y + 46, 110, h - 46, 0, "#F1ECE3");
      for (let i = 0; i < 5; i++) rr(ctx, x + 18, y + 72 + i * 40, 74, 14, 7, i === 1 ? accent : "#DDD5C8");
      for (let i = 0; i < 3; i++) {
        rr(ctx, x + 132 + i * 96, y + 72, 84, 70, 12, "#FFFFFF");
        rr(ctx, x + 144 + i * 96, y + 86, 46, 16, 6, i === 0 ? accent : "#E5DED2");
        rr(ctx, x + 144 + i * 96, y + 112, 30, 12, 6, "#EDE6DA");
      }
      rr(ctx, x + 132, y + 162, 276, 190, 14, "#FFFFFF");
      const bars = [70, 110, 90, 150, 120, 170];
      bars.forEach((b, i) => rr(ctx, x + 154 + i * 42, y + 330 - b, 26, b, 6, i === 5 ? accent : "#C4B5FD"));
      for (let i = 0; i < 3; i++) {
        rr(ctx, x + 132, y + 372 + i * 30, 276, 22, 8, "#FFFFFF");
        rr(ctx, x + 144, y + 379 + i * 30, 12, 8, 4, i === 0 ? "#34D399" : "#DDD5C8");
      }
    }
  } else if (kind === "game") {
    // an arcade screen with a little level
    rr(ctx, x, y, w, h, 0, "#1E1B3A");
    rr(ctx, x + 30, y + 30, w - 60, 300, 14, "#0F172A");
    ctx.fillStyle = "#FDE68A";
    for (let i = 0; i < 30; i++) ctx.fillRect(x + 46 + ((i * 97) % (w - 100)), y + 44 + ((i * 53) % 120), 3, 3);
    rr(ctx, x + 30, y + 286, w - 60, 44, 0, "#16A34A");
    [[90, 240], [190, 210], [290, 250]].forEach(([px, py]) => rr(ctx, x + px, y + py, 70, 14, 4, "#A16207"));
    rr(ctx, x + 110, y + 246, 30, 40, 6, accent);
    rr(ctx, x + 116, y + 254, 8, 8, 2, "#FFFFFF");
    [[210, 186], [310, 226], [250, 160]].forEach(([cx, cy]) => {
      ctx.fillStyle = "#FBBF24";
      ctx.beginPath();
      ctx.arc(x + cx, y + cy, 9, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.font = "700 22px 'JetBrains Mono', monospace";
    ctx.fillStyle = "#FDE68A";
    ctx.fillText("SCORE 01250", x + 48, y + 62);
    rr(ctx, x + 60, y + 362, 120, 120, 60, "#312E81");
    rr(ctx, x + 102, y + 380, 36, 84, 10, "#4338CA");
    rr(ctx, x + 78, y + 404, 84, 36, 10, "#4338CA");
    ["#EF4444", "#22C55E"].forEach((c, i) => rr(ctx, x + 270 + i * 70, y + 384 + (i ? -14 : 14), 56, 56, 28, c));
  } else {
    // a kit: a stack of finished pages, checked off
    for (let i = 2; i >= 0; i--) {
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate((i - 1) * 0.06);
      rr(ctx, -150, -190, 300, 380, 16, i === 0 ? "#FFFFFF" : "#F1ECE3");
      ctx.restore();
    }
    const px = x + w / 2 - 150, py = y + h / 2 - 190;
    rr(ctx, px + 28, py + 30, 160, 22, 8, accent);
    for (let i = 0; i < 6; i++) {
      rr(ctx, px + 28, py + 84 + i * 46, 26, 26, 8, i < 5 ? accent : "#E5DED2");
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 4;
      if (i < 5) {
        ctx.beginPath();
        ctx.moveTo(px + 34, py + 97 + i * 46);
        ctx.lineTo(px + 40, py + 103 + i * 46);
        ctx.lineTo(px + 49, py + 91 + i * 46);
        ctx.stroke();
      }
      rr(ctx, px + 68, py + 90 + i * 46, 190 - (i % 3) * 30, 14, 7, "#E5DED2");
    }
  }
  ctx.restore();
}

/** Draw the card. `picture` is the poster for a poster card. */
export async function makeResultCard(o: { kind: CardKind; title: string; nick?: string | null; what?: string; picture?: string }): Promise<string | undefined> {
  try {
    await Promise.all([document.fonts.load("800 60px 'Space Grotesk'"), document.fonts.load("500 26px Inter"), document.fonts.load("700 20px Inter")]).catch(() => {});
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext("2d");
    if (!ctx) return undefined;
    const accent = ACCENT[o.kind];

    // the office floor: warm boards
    ctx.fillStyle = "#F4EFE6";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(160,113,76,0.06)";
    for (let i = 0; i < 14; i++) ctx.fillRect(0, i * 46, W, 2);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, W, 10);

    const pic = o.picture ? await loadImage(o.picture) : null;
    art(ctx, o.kind, accent, pic);

    const logo = await loadImage("/favicon.svg");
    if (logo) ctx.drawImage(logo, 72, 58, 50, 50);
    ctx.textBaseline = "middle";
    ctx.font = "700 32px 'Space Grotesk', Inter, sans-serif";
    ctx.fillStyle = "#13203F";
    ctx.fillText("Agent", 134, 84);
    const aw = ctx.measureText("Agent").width;
    ctx.fillStyle = "#E8960C";
    ctx.fillText("Floor", 134 + aw, 84);

    const what = (o.kind === "kit" ? o.what || "kit" : CARD_LABEL[o.kind]).toUpperCase();
    ctx.font = "800 20px Inter, sans-serif";
    const label = withArticle(what).toUpperCase();
    const lw = ctx.measureText(label).width + 36;
    rr(ctx, 72, 150, lw, 42, 21, accent);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(label, 90, 172);

    ctx.font = "800 58px 'Space Grotesk', Inter, sans-serif";
    ctx.fillStyle = "#13203F";
    const title = lines(ctx, o.title, 580, 3);
    title.forEach((l, i) => ctx.fillText(l, 72, 254 + i * 68));
    const y = 254 + title.length * 68 + 4;
    ctx.font = "500 26px Inter, sans-serif";
    ctx.fillStyle = "#5B5346";
    ctx.fillText(`by ${o.nick || "a visitor"}, with the AI team`, 72, y);

    const crew = TEAM.slice(0, 5);
    crew.forEach((e, i) => face(ctx, 96 + i * 40, H - 78, 22, e));
    ctx.font = "700 24px Inter, sans-serif";
    ctx.fillStyle = "#13203F";
    ctx.fillText("Build your own, free", 96 + crew.length * 40 + 6, H - 92);
    ctx.font = "500 20px Inter, sans-serif";
    ctx.fillStyle = "#8A7F6E";
    ctx.fillText("agentfloor.works", 96 + crew.length * 40 + 6, H - 62);

    let url = cv.toDataURL("image/jpeg", 0.86);
    if (url.length > 390_000) url = cv.toDataURL("image/jpeg", 0.7);
    return url.length <= 390_000 ? url : undefined;
  } catch {
    return undefined;
  }
}
