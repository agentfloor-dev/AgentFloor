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
    case "rug":
      flatRect(ctx, x + 0.08, y + 0.08, 1.84, 1.84, "#7C3AED");
      flatRect(ctx, x + 0.22, y + 0.22, 1.56, 1.56, "#EDE9FE");
      flatRect(ctx, x + 0.5, y + 0.5, 1.0, 1.0, "#C4B5FD");
      break;
  }
  ctx.restore();
}
