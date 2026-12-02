// The Agent Studio "test arena" screen on floor 3's back wall: the agent being built, its tests and
// how they did. Idle, it shows the arena waiting for the next agent.

export interface ArenaState {
  /** the agent's name */
  name: string;
  /** who is working on it now (shown in the corner) */
  step: string;
  tests: { label: string; pass: boolean | null }[];
}

const PASTEL = ["#C4B5FD", "#A7F3D0", "#FBCFB8", "#FDE68A", "#BAE6FD"];

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Draw the arena in a w×h box (screen units, top left at 0,0). */
export function drawArenaScreen(ctx: CanvasRenderingContext2D, w: number, h: number, s: ArenaState | null, t: number) {
  rounded(ctx, 0, 0, w, h, 4);
  ctx.fillStyle = "#1E1B33";
  ctx.fill();
  ctx.strokeStyle = "#E9E3FA";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.save();
  rounded(ctx, 2, 2, w - 4, h - 4, 3);
  ctx.clip();
  // soft pastel glow along the bottom
  const g = ctx.createLinearGradient(0, h * 0.4, 0, h);
  g.addColorStop(0, "rgba(196,181,253,0)");
  g.addColorStop(1, "rgba(196,181,253,0.22)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.textBaseline = "middle";
  ctx.fillStyle = "#C4B5FD";
  ctx.font = "700 6.5px 'Space Grotesk', Inter, sans-serif";
  ctx.fillText("TEST ARENA", 6, 7);
  const tests = s?.tests ?? [];
  if (!s) {
    // idle: five pastel dots taking turns, and a waiting line
    for (let i = 0; i < 5; i++) {
      const on = Math.floor(t * 1.5) % 5 === i;
      ctx.fillStyle = on ? PASTEL[i] : "rgba(255,255,255,0.14)";
      ctx.beginPath();
      ctx.arc(w / 2 - 20 + i * 10, h / 2 - 2, on ? 3.2 : 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(233,227,250,0.75)";
    ctx.font = "600 6px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("waiting for the next agent", w / 2, h / 2 + 10);
    ctx.textAlign = "start";
    ctx.restore();
    return;
  }
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 8px 'Space Grotesk', Inter, sans-serif";
  ctx.fillText(s.name.length > 22 ? `${s.name.slice(0, 21)}…` : s.name, 6, 17);
  ctx.fillStyle = "rgba(233,227,250,0.7)";
  ctx.font = "600 5.5px Inter, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(s.step, w - 6, 7);
  ctx.textAlign = "start";
  const rows = tests.slice(0, 6);
  const top = 26, rh = Math.min(8, (h - top - 4) / Math.max(1, rows.length));
  rows.forEach((r, i) => {
    const y = top + i * rh;
    const col = r.pass === null ? "rgba(255,255,255,0.35)" : r.pass ? "#6EE7B7" : "#FCA5A5";
    ctx.fillStyle = col;
    rounded(ctx, 6, y - 2.5, 5, 5, 1.5);
    if (r.pass === null && Math.floor(t * 3 + i) % 2 === 0) ctx.globalAlpha = 0.5;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(255,255,255,0.86)";
    ctx.font = "600 5.5px Inter, sans-serif";
    const label = r.label.length > 34 ? `${r.label.slice(0, 33)}…` : r.label;
    ctx.fillText(label, 15, y);
    ctx.fillStyle = col;
    ctx.textAlign = "right";
    ctx.fillText(r.pass === null ? "…" : r.pass ? "PASS" : "FAIL", w - 6, y);
    ctx.textAlign = "start";
  });
  ctx.restore();
}

/** The Gaming nook's TV: a slow pastel game of two paddles and a ball. */
export function drawGameTv(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  rounded(ctx, 0, 0, w, h, 3);
  ctx.fillStyle = "#151325";
  ctx.fill();
  ctx.strokeStyle = "#2A2640";
  ctx.lineWidth = 3;
  ctx.stroke();
  const px = (Math.sin(t * 1.3) * 0.5 + 0.5) * (w - 16) + 8;
  const py = (Math.abs(Math.sin(t * 2.1)) * 0.8 + 0.1) * (h - 8) + 4;
  ctx.fillStyle = "#FBCFB8";
  ctx.fillRect(4, py - 6, 2.5, 12);
  ctx.fillStyle = "#A7F3D0";
  ctx.fillRect(w - 6.5, h - py - 6, 2.5, 12);
  ctx.fillStyle = "#FDE68A";
  ctx.beginPath();
  ctx.arc(px, py, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(196,181,253,0.35)";
  ctx.setLineDash([2, 3]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w / 2, 3);
  ctx.lineTo(w / 2, h - 3);
  ctx.stroke();
  ctx.setLineDash([]);
}
