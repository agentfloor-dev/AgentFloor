// Drawing the decor you place in your own office (2D). Plants and bean bags reuse the office's own
// furniture; lamps, shelves and rugs are drawn here.
import type { DecorItem } from "./arrange";
import { box, drawFurniture, flatRect, iso } from "./draw";

export function drawDecorItem(ctx: CanvasRenderingContext2D, it: DecorItem, t: number, ghost = false) {
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.5;
  const { x, y } = it;
  switch (it.kind) {
    case "plant":
    case "bigPlant":
    case "beanbag":
      drawFurniture(ctx, { kind: it.kind, x, y, w: 1, d: 1, walkable: it.kind === "beanbag" }, 0.3, t);
      break;
    case "lamp": {
      const glow = iso(x + 0.5, y + 0.5, 1.5);
      const g = ctx.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, 46);
      g.addColorStop(0, "rgba(255,214,140,0.45)");
      g.addColorStop(1, "rgba(255,214,140,0)");
      ctx.fillStyle = g;
      ctx.fillRect(glow.x - 46, glow.y - 46, 92, 92);
      box(ctx, x + 0.38, y + 0.38, 0, 0.24, 0.24, 0.04, { top: "#334155", left: "#1E293B", right: "#0F172A" });
      box(ctx, x + 0.47, y + 0.47, 0.04, 0.06, 0.06, 1.4, { top: "#475569", left: "#334155", right: "#1E293B" });
      box(ctx, x + 0.3, y + 0.3, 1.38, 0.4, 0.4, 0.3, { top: "#FEF3C7", left: "#FDE68A", right: "#FCD34D" });
      break;
    }
    case "shelf": {
      const wood = { top: "#A0714C", left: "#8B5E3C", right: "#7A5134" };
      box(ctx, x + 0.12, y + 0.32, 0, 0.76, 0.36, 1.45, wood);
      const cols = ["#2F5BEA", "#DC2626", "#059669", "#F59E0B", "#7C3AED", "#0EA5E9"];
      for (let row = 0; row < 3; row++) {
        for (let k = 0; k < 4; k++) box(ctx, x + 0.18 + k * 0.17, y + 0.66, 0.18 + row * 0.45, 0.13, 0.03, 0.32 - (k % 2) * 0.06, { top: cols[(row * 4 + k) % 6], left: cols[(row * 4 + k) % 6], right: cols[(row * 4 + k + 1) % 6] });
      }
      break;
    }
    case "armchair": {
      // velvet armchair: seat, back and arms, deep burgundy with gold feet
      const v = { top: "#9F1239", left: "#881337", right: "#701A2E" };
      for (const [fx, fy] of [[0.2, 0.2], [0.72, 0.2], [0.2, 0.72], [0.72, 0.72]]) box(ctx, x + fx, y + fy, 0, 0.08, 0.08, 0.14, { top: "#FCD34D", left: "#D4A72C", right: "#B8901F" });
      box(ctx, x + 0.16, y + 0.16, 0.14, 0.68, 0.68, 0.26, v);
      box(ctx, x + 0.16, y + 0.16, 0.4, 0.68, 0.16, 0.5, v);
      box(ctx, x + 0.16, y + 0.32, 0.4, 0.14, 0.52, 0.16, v);
      box(ctx, x + 0.7, y + 0.32, 0.4, 0.14, 0.52, 0.16, v);
      break;
    }
    case "brassLamp": {
      const glow = iso(x + 0.5, y + 0.5, 1.6);
      const g = ctx.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, 52);
      g.addColorStop(0, "rgba(255,200,110,0.5)");
      g.addColorStop(1, "rgba(255,200,110,0)");
      ctx.fillStyle = g;
      ctx.fillRect(glow.x - 52, glow.y - 52, 104, 104);
      const brass = { top: "#FCD34D", left: "#D4A72C", right: "#B8901F" };
      box(ctx, x + 0.34, y + 0.34, 0, 0.32, 0.32, 0.05, brass);
      box(ctx, x + 0.47, y + 0.47, 0.05, 0.06, 0.06, 1.45, brass);
      box(ctx, x + 0.26, y + 0.26, 1.45, 0.48, 0.48, 0.34, { top: "#FFF7D6", left: "#14532D", right: "#166534" });
      break;
    }
    case "trophy": {
      box(ctx, x + 0.24, y + 0.24, 0, 0.52, 0.52, 0.5, { top: "#1F2937", left: "#111827", right: "#0B1220" });
      box(ctx, x + 0.4, y + 0.4, 0.5, 0.2, 0.2, 0.12, { top: "#FCD34D", left: "#D4A72C", right: "#B8901F" });
      box(ctx, x + 0.46, y + 0.46, 0.62, 0.08, 0.08, 0.2, { top: "#FCD34D", left: "#D4A72C", right: "#B8901F" });
      box(ctx, x + 0.32, y + 0.32, 0.82, 0.36, 0.36, 0.34, { top: "#FDE68A", left: "#F59E0B", right: "#D97706" });
      break;
    }
    case "podium": {
      // three steps: silver, gold in the middle (tallest), bronze, with a star on top
      box(ctx, x + 0.08, y + 0.3, 0, 0.28, 0.42, 0.34, { top: "#E5E7EB", left: "#CBD5E1", right: "#94A3B8" });
      box(ctx, x + 0.36, y + 0.3, 0, 0.28, 0.42, 0.56, { top: "#FDE68A", left: "#F59E0B", right: "#D97706" });
      box(ctx, x + 0.64, y + 0.3, 0, 0.28, 0.42, 0.24, { top: "#FDBA74", left: "#C2410C", right: "#9A3412" });
      box(ctx, x + 0.45, y + 0.46, 0.56, 0.1, 0.1, 0.3, { top: "#FFF7D6", left: "#FCD34D", right: "#EAB308" });
      const top = iso(x + 0.5, y + 0.5, 1.0);
      ctx.fillStyle = "#FBBF24";
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 4 : 9;
        ctx.lineTo(top.x + Math.cos(a) * r, top.y + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "goldTree": {
      // a small tree in a black pot, with round gold leaves that catch the light
      const shine = iso(x + 0.5, y + 0.5, 1.25);
      const g = ctx.createRadialGradient(shine.x, shine.y, 0, shine.x, shine.y, 44);
      g.addColorStop(0, "rgba(253,224,71,0.35)");
      g.addColorStop(1, "rgba(253,224,71,0)");
      ctx.fillStyle = g;
      ctx.fillRect(shine.x - 44, shine.y - 44, 88, 88);
      box(ctx, x + 0.3, y + 0.3, 0, 0.4, 0.4, 0.32, { top: "#1F2937", left: "#111827", right: "#0B1220" });
      box(ctx, x + 0.47, y + 0.47, 0.32, 0.06, 0.06, 0.62, { top: "#A16207", left: "#854D0E", right: "#713F12" });
      const leaves: [number, number, number, number][] = [
        [0.32, 0.5, 1.0, 8.5], [0.68, 0.5, 1.0, 8.5], [0.5, 0.32, 1.05, 8.5], [0.5, 0.68, 0.98, 8.5],
        [0.4, 0.42, 1.26, 7.5], [0.6, 0.58, 1.24, 7.5], [0.5, 0.5, 1.42, 7.5],
      ];
      for (const [lx, ly, lz, r] of leaves) {
        const p = iso(x + lx, y + ly, lz);
        const lg = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, 1, p.x, p.y, r);
        lg.addColorStop(0, "#FEF3C7");
        lg.addColorStop(0.45, "#FACC15");
        lg.addColorStop(1, "#B45309");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "rug":
      flatRect(ctx, x + 0.08, y + 0.08, 1.84, 1.84, "#7C3AED");
      flatRect(ctx, x + 0.22, y + 0.22, 1.56, 1.56, "#EDE9FE");
      flatRect(ctx, x + 0.5, y + 0.5, 1.0, 1.0, "#C4B5FD");
      break;
  }
  ctx.restore();
}
