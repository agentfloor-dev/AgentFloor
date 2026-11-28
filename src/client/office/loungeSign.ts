// The "HOLDER LOUNGE" sign over the gold glass door (2D and 3D share this drawing).
/** Sign extent on the y = 9 partition, tiles (x) and height units (z). Local px: 1/32 tile, 1/40 height. */
export const LOUNGE_SIGN = { x0: 26.1, x1: 28.9, y: 9, z0: 1.32, z1: 1.72 };

export function drawLoungeSign(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const u = h / 16;
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, "#B8892B");
  g.addColorStop(0.5, "#F5D27A");
  g.addColorStop(1, "#B8892B");
  ctx.fillStyle = "#1A1410";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 2.2 * u);
  ctx.fill();
  ctx.strokeStyle = g;
  ctx.lineWidth = 1 * u;
  ctx.beginPath();
  ctx.roundRect(1.2 * u, 1.2 * u, w - 2.4 * u, h - 2.4 * u, 1.6 * u);
  ctx.stroke();
  ctx.fillStyle = g;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${7.4 * u}px 'Space Grotesk', Inter, sans-serif`;
  ctx.fillText("HOLDER LOUNGE", w / 2, h * 0.53);
  ctx.restore();
}
