// A hero of your own: Celeste turns a photo or a drawing into a 12×12 pixel sprite, in the browser (the
// picture never leaves it). The background is found from the edges and cut away, the subject is cropped
// to fill the sprite, and its colours are reduced to a few, like the rest of the game's art.

const SIZE = 12;
const WORK = 96;
const MAX_COLOURS = 5;

type RGB = [number, number, number];
const dist2 = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const hex = (c: RGB) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

async function load(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file);
}

/** The few colours that best cover these (k-means, started from the most different ones). */
function palette(px: RGB[], k: number): RGB[] {
  if (!px.length) return [];
  const centres: RGB[] = [px[Math.floor(px.length / 2)]];
  while (centres.length < k) {
    let best = -1, far = px[0];
    for (const p of px) {
      const d = Math.min(...centres.map((c) => dist2(p, c)));
      if (d > best) (best = d), (far = p);
    }
    if (best < 300) break; // the rest are close enough to what we have
    centres.push(far);
  }
  for (let round = 0; round < 8; round++) {
    const sum = centres.map(() => [0, 0, 0, 0]);
    for (const p of px) {
      let i = 0, d = Infinity;
      centres.forEach((c, j) => {
        const dd = dist2(p, c);
        if (dd < d) (d = dd), (i = j);
      });
      sum[i][0] += p[0];
      sum[i][1] += p[1];
      sum[i][2] += p[2];
      sum[i][3]++;
    }
    sum.forEach((s, j) => {
      if (s[3]) centres[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
  }
  return centres;
}

export interface PixelHero {
  palette: Record<string, string>;
  rows: string[];
}

/** The picture as a 12×12 sprite: rows of palette letters, "." see-through. */
export async function pixelHero(file: Blob): Promise<PixelHero> {
  const img = await load(file);
  // the middle square of the picture, small
  const side = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = WORK;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, WORK, WORK);
  img.close();
  const data = g.getImageData(0, 0, WORK, WORK).data;
  const at = (x: number, y: number): RGB => {
    const i = (y * WORK + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const seeThrough = (x: number, y: number) => data[(y * WORK + x) * 4 + 3] < 128;

  // the background: what touches the edges and looks like the edge colours (flood fill)
  const edge: RGB[] = [];
  for (let i = 0; i < WORK; i += 4) edge.push(at(i, 0), at(i, WORK - 1), at(0, i), at(WORK - 1, i));
  const bgCols = palette(edge, 3);
  const bg = new Uint8Array(WORK * WORK);
  const isBgLike = (x: number, y: number) => seeThrough(x, y) || bgCols.some((b) => dist2(at(x, y), b) < 2400);
  const stack: number[] = [];
  for (let i = 0; i < WORK; i++) stack.push(i, 0, i, WORK - 1, 0, i, WORK - 1, i);
  while (stack.length) {
    const y = stack.pop()!, x = stack.pop()!;
    if (x < 0 || y < 0 || x >= WORK || y >= WORK) continue;
    const k = y * WORK + x;
    if (bg[k] || !isBgLike(x, y)) continue;
    bg[k] = 1;
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
  // nothing left (a photo that is all background-like)? keep the whole picture
  let fg = 0;
  for (let k = 0; k < bg.length; k++) if (!bg[k]) fg++;
  if (fg < WORK * WORK * 0.04) bg.fill(0);

  // crop to the subject, square, with a little room
  let x0 = WORK, y0 = WORK, x1 = -1, y1 = -1;
  for (let y = 0; y < WORK; y++)
    for (let x = 0; x < WORK; x++)
      if (!bg[y * WORK + x]) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
  const box = Math.max(x1 - x0 + 1, y1 - y0 + 1, SIZE);
  const bx = Math.max(0, Math.min(WORK - box, Math.round((x0 + x1 + 1) / 2 - box / 2)));
  const by = Math.max(0, Math.min(WORK - box, Math.round((y0 + y1 + 1) / 2 - box / 2)));

  // each sprite pixel: the block's main colour (not the average, so edges don't smudge), if enough of
  // the block is the subject
  const cells: (RGB | null)[] = [];
  const step = box / SIZE;
  for (let sy = 0; sy < SIZE; sy++)
    for (let sx = 0; sx < SIZE; sx++) {
      const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
      let n = 0, all = 0;
      for (let y = Math.floor(by + sy * step); y < Math.floor(by + (sy + 1) * step); y++)
        for (let x = Math.floor(bx + sx * step); x < Math.floor(bx + (sx + 1) * step); x++) {
          all++;
          if (bg[y * WORK + x]) continue;
          const p = at(x, y);
          const key = ((p[0] >> 5) << 6) | ((p[1] >> 5) << 3) | (p[2] >> 5);
          const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
          bin.n++;
          bin.r += p[0];
          bin.g += p[1];
          bin.b += p[2];
          bins.set(key, bin);
          n++;
        }
      if (!n || n < all * 0.35) {
        cells.push(null);
        continue;
      }
      const top = [...bins.values()].sort((a, b) => b.n - a.n)[0];
      cells.push([top.r / top.n, top.g / top.n, top.b / top.n]);
    }

  // a few colours, a bit brighter and punchier, like pixel art
  const pal = palette(cells.filter((x): x is RGB => !!x), MAX_COLOURS).map((c) => {
    const m = (c[0] + c[1] + c[2]) / 3;
    return c.map((v) => (v - m) * 1.25 + m + 8) as RGB;
  });
  const keys = "abcdefgh";
  const rows: string[] = [];
  for (let sy = 0; sy < SIZE; sy++) {
    let row = "";
    for (let sx = 0; sx < SIZE; sx++) {
      const p = cells[sy * SIZE + sx];
      if (!p || !pal.length) {
        row += ".";
        continue;
      }
      let i = 0, d = Infinity;
      pal.forEach((c, j) => {
        const dd = dist2(p, c);
        if (dd < d) (d = dd), (i = j);
      });
      row += keys[i];
    }
    rows.push(row);
  }
  if (rows.every((r) => /^\.+$/.test(r))) throw new Error("empty");
  return { palette: Object.fromEntries(pal.map((c, i) => [keys[i], hex(c)])), rows };
}
