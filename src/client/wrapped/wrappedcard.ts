// The picture for a Wrapped share card: 1200 × 630 JPEG, drawn in the browser. The year, who you are, your office
// self, four numbers, and your favorite employee drawn large.
import { TEAM_BY_ID } from "../../shared/team";
import { PERSONALITIES, type WrappedStats } from "../../shared/wrapped";
import { portrait } from "../chatapp/portrait";
import { loadImage } from "../share/ogcard";

const W = 1200;
const H = 630;
const NAVY = "#13203F";
const AMB = "#E8960C";

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

export async function makeWrappedCard(s: WrappedStats, nick: string | null): Promise<string | undefined> {
  try {
    await Promise.all([document.fonts.load("800 60px 'Space Grotesk'"), document.fonts.load("600 24px Inter"), document.fonts.load("800 18px Inter")]).catch(() => {});
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext("2d");
    if (!ctx) return undefined;
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, W, H);
    // confetti along the top
    const cols = [AMB, "#BE185D", "#0D9488", "#8B5CF6", "#60A5FA"];
    for (let i = 0; i < 34; i++) {
      const x = (i * 137) % W, y = 18 + ((i * 53) % 70);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((i * 41) % 180);
      ctx.fillStyle = cols[i % cols.length];
      ctx.globalAlpha = 0.7;
      ctx.fillRect(-7, -3, 14, 6);
      ctx.restore();
    }
    const logo = await loadImage("/favicon.svg");
    if (logo) ctx.drawImage(logo, 64, 112, 44, 44);
    ctx.textBaseline = "middle";
    ctx.font = "700 30px 'Space Grotesk', Inter, sans-serif";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText("Agent", 120, 135);
    ctx.fillStyle = AMB;
    ctx.fillText("Floor", 120 + ctx.measureText("Agent").width, 135);

    ctx.font = "800 20px Inter, sans-serif";
    ctx.fillStyle = "#FFC864";
    ctx.fillText(`${s.year} · WRAPPED`, 64, 200);
    ctx.font = "800 64px 'Space Grotesk', Inter, sans-serif";
    ctx.fillStyle = "#FFFFFF";
    const who = nick ? `${nick}'s year` : "My year in the office";
    ctx.fillText(who.length > 22 ? `${who.slice(0, 21)}…` : who, 64, 262);
    const p = PERSONALITIES[s.personality];
    ctx.font = "800 44px 'Space Grotesk', Inter, sans-serif";
    ctx.fillStyle = AMB;
    ctx.fillText(p.name, 64, 330);
    ctx.font = "600 23px Inter, sans-serif";
    ctx.fillStyle = "#C9D3EC";
    ctx.fillText(p.line, 64, 374);

    // four numbers
    const stats: [string, string][] = [
      [s.counts.tasks.toLocaleString("en-US"), s.counts.tasks === 1 ? "task" : "tasks"],
      [s.made.toLocaleString("en-US"), "things made"],
      [`${s.met}/${s.teamSize}`, "of the team"],
      [s.streakBest ? `${s.streakBest}` : `${s.level}`, s.streakBest ? "days in a row" : "level"],
    ];
    stats.forEach(([n, l], i) => {
      const x = 64 + i * 162;
      rr(ctx, x, 430, 148, 116, 16, "rgba(255,255,255,0.08)");
      ctx.font = "800 40px 'Space Grotesk', Inter, sans-serif";
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(n, x + 16, 474);
      ctx.font = "600 17px Inter, sans-serif";
      ctx.fillStyle = "#C9D3EC";
      ctx.fillText(l, x + 16, 516);
    });

    // the favorite employee, framed on the right
    const fav = s.top[0];
    rr(ctx, 760, 96, 376, 450, 28, "#F4EFE6");
    if (fav) {
      const e = TEAM_BY_ID[fav.id];
      const img = await loadImage(portrait(fav.id, 260));
      if (img) ctx.drawImage(img, 818, 122, 260, 260);
      ctx.textAlign = "center";
      ctx.font = "800 17px Inter, sans-serif";
      ctx.fillStyle = AMB;
      ctx.fillText("FAVORITE EMPLOYEE", 948, 410);
      ctx.font = "800 40px 'Space Grotesk', Inter, sans-serif";
      ctx.fillStyle = NAVY;
      ctx.fillText(e.name, 948, 456);
      ctx.font = "600 20px Inter, sans-serif";
      ctx.fillStyle = "#5B5346";
      ctx.fillText(`${fav.tasks} ${fav.tasks === 1 ? "task" : "tasks"} together`, 948, 500);
      ctx.textAlign = "left";
    } else {
      ctx.textAlign = "center";
      ctx.font = "800 34px 'Space Grotesk', Inter, sans-serif";
      ctx.fillStyle = NAVY;
      ctx.fillText(`Level ${s.level}`, 948, 300);
      ctx.font = "600 20px Inter, sans-serif";
      ctx.fillStyle = "#5B5346";
      ctx.fillText(`${s.badges} ${s.badges === 1 ? "badge" : "badges"}`, 948, 344);
      ctx.textAlign = "left";
    }
    ctx.font = "600 19px Inter, sans-serif";
    ctx.fillStyle = "#8EA0C8";
    ctx.fillText("Play your own year at agentfloor.works", 64, 592);
    return cv.toDataURL("image/jpeg", 0.86);
  } catch {
    return undefined;
  }
}
