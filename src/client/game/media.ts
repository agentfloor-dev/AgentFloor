// Celeste's sprite sheet and the game's cover, drawn in the browser from the pixel grids.
import type { GameArt, GameDesign } from "../../shared/gamestudio";

export function spriteCanvas(art: GameArt, name: string, scale: number): HTMLCanvasElement | null {
  const rows = art.sprites[name];
  if (!rows) return null;
  const c = document.createElement("canvas");
  c.width = rows[0].length * scale;
  c.height = rows.length * scale;
  const g = c.getContext("2d")!;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const col = art.palette[ch];
    if (ch === "." || !col) return;
    g.fillStyle = col;
    g.fillRect(x * scale, y * scale, scale, scale);
  }));
  return c;
}

/** Every sprite side by side on a dark sheet, with its name under it (PNG). */
export function spriteSheet(art: GameArt): HTMLCanvasElement {
  const names = Object.keys(art.sprites);
  const scale = 8, cell = 16 * scale + 40;
  const c = document.createElement("canvas");
  c.width = Math.max(1, names.length) * cell + 40;
  c.height = cell + 90;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1E1B33";
  g.fillRect(0, 0, c.width, c.height);
  names.forEach((n, i) => {
    const s = spriteCanvas(art, n, scale);
    if (!s) return;
    const x = 40 + i * cell, y = 30 + (16 * scale - s.height) / 2;
    g.fillStyle = "rgba(255,255,255,0.05)";
    g.fillRect(x - 8, 22, 16 * scale + 16, 16 * scale + 16);
    g.drawImage(s, x + (16 * scale - s.width) / 2, y);
    g.fillStyle = "#C4B5FD";
    g.font = "700 22px ui-monospace, Menlo, monospace";
    g.textAlign = "center";
    g.fillText(n, x + (16 * scale) / 2, 16 * scale + 70);
  });
  // the palette along the bottom
  Object.values(art.palette).forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect(40 + i * 36, c.height - 26, 28, 14);
  });
  return c;
}

/** A 1200×675 cover: the title, the pitch, the hero big and the rest of the cast, on a pastel dusk. */
export function gameCover(design: GameDesign, art: GameArt): HTMLCanvasElement {
  const W = 1200, H = 675;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#2A2150");
  sky.addColorStop(1, "#5B4A9A");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // pixel stars
  for (let i = 0; i < 60; i++) {
    g.fillStyle = i % 3 ? "rgba(255,255,255,0.35)" : "#FDE68A";
    g.fillRect((i * 197) % W, (i * 89) % 380, 4, 4);
  }
  // ground
  g.fillStyle = "#7CCFA9";
  g.fillRect(0, H - 120, W, 120);
  g.fillStyle = "#A7F3D0";
  g.fillRect(0, H - 120, W, 14);
  const hero = spriteCanvas(art, "player", 22);
  if (hero) g.drawImage(hero, W - hero.width - 120, H - 120 - hero.height);
  const cast = Object.keys(art.sprites).filter((n) => n !== "player").slice(0, 4);
  cast.forEach((n, i) => {
    const s = spriteCanvas(art, n, 8);
    if (s) g.drawImage(s, 80 + i * 150, H - 120 - s.height);
  });
  g.fillStyle = "#FFFFFF";
  let size = 96;
  g.font = `800 ${size}px 'Space Grotesk', Inter, sans-serif`;
  while (g.measureText(design.title).width > 720 && size > 48) g.font = `800 ${(size -= 4)}px 'Space Grotesk', Inter, sans-serif`;
  g.fillText(design.title, 80, 170);
  g.fillStyle = "#E9E3FA";
  g.font = "500 30px Inter, sans-serif";
  const words = design.pitch.split(/\s+/);
  let line = "", y = 230;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > 680 && line) {
      g.fillText(line, 80, y);
      line = w;
      y += 40;
      if (y > 320) break;
    } else line = t;
  }
  if (line && y <= 320) g.fillText(line, 80, y);
  g.fillStyle = "#A7F3D0";
  g.font = "700 22px ui-monospace, Menlo, monospace";
  g.fillText("GAME STUDIO · AGENTFLOOR", 80, 80);
  return c;
}
