// Holder milestone party: for a week after the $AGFL holder count crosses a milestone, a banner
// hangs on the back wall (2D and 3D share this drawing). Each visitor also gets one party.

/** Banner on the y = 0 wall, in tiles (x) and height units (z). Local px: 1/32 tile, 1/40 height. */
export const BANNER = { x0: 9.3, x1: 13.7, z0: 1.6, z1: 2.2 };
/** The drawing reaches past the banner for the bunting: local box (relative to the banner's top-left). */
export const BANNER_BOX = { x: -35, y: -6, w: 211, h: 32 };

export const PARTY_DAYS = 7;
export const PARTY_KEY = "agentfloor.party";

const FLAGS = ["#2F5BEA", "#FFB020", "#14B8A6", "#EC4899", "#8B5CF6", "#22C55E"];

function bunting(ctx: CanvasRenderingContext2D, x0: number, x1: number) {
  const sag = 4;
  const y = (x: number) => -3 + sag * Math.sin(((x - x0) / (x1 - x0)) * Math.PI);
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  for (let x = x0; x <= x1; x += 1) (x === x0 ? ctx.moveTo : ctx.lineTo).call(ctx, x, y(x));
  ctx.stroke();
  const n = Math.max(2, Math.round((x1 - x0) / 7));
  for (let i = 0; i < n; i++) {
    const a = x0 + ((i + 0.5) * (x1 - x0)) / n;
    ctx.fillStyle = FLAGS[i % FLAGS.length];
    ctx.beginPath();
    ctx.moveTo(a - 2.4, y(a - 2.4));
    ctx.lineTo(a + 2.4, y(a + 2.4));
    ctx.lineTo(a, y(a) + 6);
    ctx.closePath();
    ctx.fill();
  }
}

/** Draw the banner and its bunting with the banner's top-left at the origin (local px). */
export function drawPartyBanner(ctx: CanvasRenderingContext2D, n: number) {
  const w = (BANNER.x1 - BANNER.x0) * 32;
  const h = (BANNER.z1 - BANNER.z0) * 40;
  ctx.save();
  bunting(ctx, BANNER_BOX.x, 0);
  bunting(ctx, w, BANNER_BOX.x + BANNER_BOX.w);
  // ribbon with notched tails
  ctx.fillStyle = "#151233";
  ctx.beginPath();
  ctx.moveTo(-6, 3);
  ctx.lineTo(4, 3);
  ctx.lineTo(4, h - 1);
  ctx.lineTo(-6, h - 1);
  ctx.lineTo(-2, (h + 2) / 2);
  ctx.closePath();
  ctx.moveTo(w + 6, 3);
  ctx.lineTo(w - 4, 3);
  ctx.lineTo(w - 4, h - 1);
  ctx.lineTo(w + 6, h - 1);
  ctx.lineTo(w + 2, (h + 2) / 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#1E1B3A";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#FFC94D";
  ctx.lineWidth = 0.7;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "800 11px 'Space Grotesk', Inter, sans-serif";
  ctx.fillStyle = "#FFC94D";
  ctx.fillText(`${n.toLocaleString("en-US")} HOLDERS`, w / 2, 10);
  ctx.font = "700 4.2px Inter, sans-serif";
  ctx.fillStyle = "#F8FAFC";
  ctx.fillText("THANK YOU FOR BEING HERE", w / 2, 19);
  ctx.restore();
}

export const PARTY_LINES = ["Woohoo!", "Let's go!", "Cheers!", "Party time!", "Best office ever!", "Cake, anyone?"];
