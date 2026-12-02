// Onchain Desk's pictures, drawn in the browser from the chain data block: Ines's holder chart,
// a transaction flow diagram, and Mei's shareable fact card. Facts and red flags only, no advice.
import { concentration, shortAddr, type HolderKind, type ViewHolder, type ViewToken, type ViewTx } from "../../shared/chainview";

export { canvasBlob } from "../commerce/media";

const FONT = '"Space Grotesk", Inter, system-ui, sans-serif';
const BODY = "Inter, system-ui, sans-serif";
const INK = "#0F172A";
const MUTED = "#64748B";
const FAINT = "#94A3B8";
const LINE = "#E2E8F0";
const RED = "#DC2626";
const GREEN = "#16A34A";

export const HOLDER_KINDS: { kind: HolderKind; label: string; color: string }[] = [
  { kind: "wallet", label: "Wallet", color: "#DB2777" },
  { kind: "pool", label: "Liquidity pool", color: "#2563EB" },
  { kind: "burn", label: "Burn address", color: "#94A3B8" },
  { kind: "locked", label: "Locked", color: "#7C3AED" },
  { kind: "contract", label: "Contract", color: "#0891B2" },
  { kind: "creator", label: "Creator", color: "#D97706" },
];
const KIND = Object.fromEntries(HOLDER_KINDS.map((k) => [k.kind, k])) as Record<HolderKind, (typeof HOLDER_KINDS)[number]>;
const TOKEN_COLORS = ["#2563EB", "#DB2777", "#D97706", "#7C3AED", "#0891B2", "#16A34A"];

export async function fonts() {
  await Promise.race([
    Promise.all([document.fonts.load(`700 40px ${FONT}`), document.fonts.load(`600 24px ${BODY}`), document.fonts.load(`500 24px ${BODY}`)]),
    new Promise((r) => setTimeout(r, 2500)),
  ]).catch(() => {});
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#FFFFFF";
  g.fillRect(0, 0, w, h);
  g.textBaseline = "middle";
  return [cv, g];
}

const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

/** Lines of at most `max` px (at most `lines` of them, the last one trimmed with …); long words are cut too. */
export function wrap(g: CanvasRenderingContext2D, text: string, max: number, lines: number): string[] {
  const words: string[] = [];
  for (const w of clean(text).split(" ").filter(Boolean)) {
    // a word wider than the box (an address, a URL) is cut into pieces that fit
    let rest = w;
    while (g.measureText(rest).width > max && rest.length > 1) {
      let n = rest.length - 1;
      while (n > 1 && g.measureText(rest.slice(0, n)).width > max) n--;
      words.push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    words.push(rest);
  }
  const out: string[] = [];
  let line = "";
  let used = 0;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width <= max || !line) line = t;
    else {
      out.push(line);
      line = w;
      if (out.length === lines) break;
    }
    used++;
  }
  if (out.length < lines && line) out.push(line);
  if (out.length === lines && used < words.length) {
    let last = out[lines - 1];
    while (last.length > 1 && g.measureText(`${last}…`).width > max) last = last.slice(0, -1);
    out[lines - 1] = `${last.replace(/[\s,.;:]+$/, "")}…`;
  }
  return out;
}

/** One line, trimmed with … to fit. */
export const fit1 = (g: CanvasRenderingContext2D, text: string, max: number) => wrap(g, text, max, 1)[0] ?? "";

export function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.min(r, Math.max(0, w) / 2, Math.max(0, h) / 2));
}

/** "2026-12-01 13:00 UTC", or null for a missing or odd time. */
export function utcStamp(readAt: string | null): string | null {
  if (!readAt) return null;
  const d = new Date(readAt);
  return Number.isNaN(d.getTime()) ? null : `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}

const pct = (n: number) => `${Number.isFinite(n) ? (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "0"}%`;

// ---------------------------------------------------------------------------------------------
// Holder chart

/** Ines's chart: the top holders (max 10) as bars coloured by kind, with concentration figures. */
export async function holderChart(t: ViewToken, readAt: string | null): Promise<HTMLCanvasElement> {
  await fonts();
  const W = 1600, H = 900;
  const [cv, g] = canvas(W, H);
  const symbol = clean(t.symbol) || clean(t.name) || shortAddr(t.address ?? "");
  const holders: ViewHolder[] = (Array.isArray(t.holders) ? t.holders : [])
    .filter((h) => h && Number.isFinite(h.share))
    .slice()
    .sort((a, b) => b.share - a.share)
    .slice(0, 10);

  g.fillStyle = INK;
  g.font = `700 48px ${FONT}`;
  g.fillText(fit1(g, `Who holds ${symbol} on ${clean(t.chain) || "this chain"}`, W - 140), 70, 78);
  g.fillStyle = MUTED;
  g.font = `500 24px ${BODY}`;
  const sub = [`Top ${holders.length || ""} holders by share of total supply`.replace("  ", " "), shortAddr(t.address ?? ""), t.holderCount != null ? `${t.holderCount.toLocaleString("en-US")} holders in all` : null, t.totalSupply ? `supply ${clean(t.totalSupply)}` : null].filter(Boolean).join(" · ");
  g.fillText(fit1(g, sub, W - 140), 70, 130);

  // bars
  const left = 70, barX = 440, barW = 520, top = 200, rowH = 56;
  if (!holders.length) {
    g.fillStyle = "#F8FAFC";
    round(g, left, top, 990, rowH * 10 - 16, 24);
    g.fill();
    g.fillStyle = MUTED;
    g.font = `600 30px ${BODY}`;
    g.textAlign = "center";
    g.fillText("No holder list in the data read", left + 495, top + (rowH * 10 - 16) / 2);
    g.textAlign = "left";
  }
  const maxShare = Math.max(1, ...holders.map((h) => h.share));
  holders.forEach((h, i) => {
    const y = top + i * rowH + rowH / 2 - 8;
    const k = KIND[h.kind] ?? KIND.wallet;
    g.fillStyle = INK;
    g.font = `700 22px ${BODY}`;
    const addr = shortAddr(h.address ?? "");
    g.fillText(addr, left, y);
    const aw = g.measureText(addr).width;
    const label = clean(h.label) || (h.kind !== "wallet" ? k.label : "");
    if (label) {
      g.fillStyle = MUTED;
      g.font = `500 20px ${BODY}`;
      g.fillText(fit1(g, label, barX - left - aw - 34), left + aw + 14, y);
    }
    g.fillStyle = "#F1F5F9";
    round(g, barX, y - 17, barW, 34, 17);
    g.fill();
    g.fillStyle = k.color;
    round(g, barX, y - 17, Math.max(h.share > 0 ? 34 : 0, (barW * Math.max(0, h.share)) / maxShare), 34, 17);
    g.fill();
    g.fillStyle = INK;
    g.font = `700 24px ${BODY}`;
    g.fillText(pct(h.share), barX + barW + 20, y);
  });

  // figures
  const c = concentration(holders);
  const px = 1110, pw = W - px - 70;
  g.fillStyle = "#F8FAFC";
  round(g, px, top - 10, pw, 400, 28);
  g.fill();
  const figs: [string, string][] = [
    [pct(c.top10), `Top ${Math.min(10, holders.length) || 10} hold`],
    [pct(c.top10Wallets), "Top 10 wallets hold (no pools, contracts or burn)"],
    ...(c.burned > 0 ? ([[pct(c.burned), "In a burn address"]] as [string, string][]) : []),
  ];
  figs.forEach(([big, caption], i) => {
    const y = top + 40 + i * 124;
    g.fillStyle = INK;
    g.font = `700 50px ${FONT}`;
    g.fillText(fit1(g, big, pw - 60), px + 30, y);
    g.fillStyle = MUTED;
    g.font = `500 22px ${BODY}`;
    wrap(g, caption, pw - 60, 2).forEach((l, j) => g.fillText(l, px + 30, y + 44 + j * 28));
  });

  // legend
  const ly = top + 430;
  g.font = `600 22px ${BODY}`;
  HOLDER_KINDS.forEach((k, i) => {
    const x = px + (i % 2) * (pw / 2), y = ly + Math.floor(i / 2) * 42;
    g.fillStyle = k.color;
    round(g, x, y - 11, 22, 22, 6);
    g.fill();
    g.fillStyle = "#334155";
    g.fillText(fit1(g, k.label, pw / 2 - 40), x + 34, y);
  });

  g.fillStyle = FAINT;
  g.font = `500 22px ${BODY}`;
  const when = utcStamp(readAt);
  g.fillText(fit1(g, `${when ? `Read ${when}` : "Read time not recorded"} · counted by code · Ines, Onchain Desk · AgentFloor`, W - 140), 70, H - 50);
  return cv;
}

// ---------------------------------------------------------------------------------------------
// Transaction diagram

/** A sequence diagram: one lifeline per address (sender first), one arrow per transfer, top to bottom. */
export async function txDiagram(tx: ViewTx): Promise<HTMLCanvasElement> {
  await fonts();
  const W = 1600;
  const MAX_LANES = 8, MAX_ROWS = 14;
  const lower = (s: string | null | undefined) => clean(s).toLowerCase();

  // arrows: the native value first (when there is one), then the transfers and approvals
  type Arrow = { from: string; to: string; text: string; dashed: boolean; color: string };
  const arrows: Arrow[] = [];
  const value = clean(tx.value);
  if (tx.from && tx.to && value && !/^0(\.0*)?(\s|$)/.test(value)) arrows.push({ from: tx.from, to: tx.to, text: value, dashed: false, color: INK });
  const tokenColor = new Map<string, string>();
  for (const t of Array.isArray(tx.transfers) ? tx.transfers : []) {
    if (!t || !t.from || !t.to) continue;
    const key = lower(t.token) || lower(t.symbol);
    if (!tokenColor.has(key)) tokenColor.set(key, TOKEN_COLORS[tokenColor.size % TOKEN_COLORS.length]);
    const sym = clean(t.symbol) || (t.token ? shortAddr(t.token) : "");
    const amount = clean(t.amount);
    arrows.push(
      t.kind === "approval"
        ? { from: t.from, to: t.to, text: `approve ${amount} ${sym}`.replace(/\s+/g, " ").trim(), dashed: true, color: tokenColor.get(key)! }
        : { from: t.from, to: t.to, text: `${amount} ${sym}`.trim() || "transfer", dashed: false, color: tokenColor.get(key)! },
    );
  }
  const shown = arrows.slice(0, MAX_ROWS);
  const hidden = arrows.length - shown.length;

  // lanes: distinct addresses in order of first appearance; the rest share an "Other addresses" lane
  const order: string[] = [];
  const seen = new Set<string>();
  for (const a of [tx.from, tx.to, ...shown.flatMap((x) => [x.from, x.to])]) {
    const k = lower(a);
    if (k && !seen.has(k)) {
      seen.add(k);
      order.push(clean(a));
    }
  }
  const overflow = order.length > MAX_LANES;
  const lanes = overflow ? order.slice(0, MAX_LANES - 1) : order;
  const laneOf = (a: string) => {
    const i = lanes.findIndex((l) => l.toLowerCase() === lower(a));
    return i >= 0 ? i : lanes.length; // the "other" lane
  };
  const laneCount = Math.max(1, lanes.length + (overflow ? 1 : 0));

  const rowH = 92, headTop = 250, rowsTop = headTop + 130;
  const rowsH = Math.max(1, shown.length) * rowH;
  const H = Math.min(2400, Math.max(720, rowsTop + rowsH + (hidden > 0 ? 50 : 0) + 130));
  const [cv, g] = canvas(W, H);

  // header
  const chain = clean(tx.chain) || "an unknown chain";
  g.fillStyle = INK;
  g.font = `700 46px ${FONT}`;
  g.fillText(fit1(g, `Transaction on ${chain}`, W - 140), 70, 76);
  const status = clean(tx.status) || "unknown";
  const sColor = /success/i.test(status) ? GREEN : /fail/i.test(status) ? RED : "#D97706";
  g.font = `700 22px ${BODY}`;
  const sw = g.measureText(status).width + 36;
  g.fillStyle = sColor;
  round(g, 70, 112, sw, 40, 20);
  g.fill();
  g.fillStyle = "#FFFFFF";
  g.fillText(status, 88, 132);
  g.fillStyle = MUTED;
  g.font = `500 24px ${BODY}`;
  const meta = [shortAddr(tx.hash ?? ""), value ? `value ${value}` : null, tx.fee ? `fee ${clean(tx.fee)}` : null, `${arrows.length - (arrows[0]?.color === INK && !arrows[0].dashed && arrows[0].text === value ? 1 : 0)} token movements`].filter(Boolean).join(" · ");
  g.fillText(fit1(g, meta, W - 140 - sw - 24), 70 + sw + 24, 132);
  g.fillStyle = FAINT;
  g.font = `500 20px ${BODY}`;
  g.fillText(fit1(g, "Read top to bottom: each arrow is one movement in the order the chain logged it. Dashed: an approval (permission to spend), not a movement.", W - 140), 70, 192);

  // lanes
  const lx = 140, lw = W - lx - 60;
  const colW = lw / laneCount;
  const cx = (i: number) => lx + colW * i + colW / 2;
  const sender = lower(tx.from);
  const called = lower(tx.to);
  const boxW = Math.min(220, colW - 16);
  for (let i = 0; i < laneCount; i++) {
    const addr = i < lanes.length ? lanes[i] : null;
    const isSender = !!addr && addr.toLowerCase() === sender;
    const x = cx(i);
    g.strokeStyle = LINE;
    g.lineWidth = 2;
    g.setLineDash([6, 8]);
    g.beginPath();
    g.moveTo(x, headTop + 64);
    g.lineTo(x, rowsTop + rowsH);
    g.stroke();
    g.setLineDash([]);
    round(g, x - boxW / 2, headTop, boxW, 56, 14);
    g.fillStyle = isSender ? INK : "#FFFFFF";
    g.fill();
    g.strokeStyle = isSender ? INK : "#CBD5E1";
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = isSender ? "#FFFFFF" : INK;
    g.font = `700 ${colW < 190 ? 17 : 20}px ${BODY}`;
    g.textAlign = "center";
    g.fillText(fit1(g, addr ? shortAddr(addr) : `Other addresses (${order.length - lanes.length})`, boxW - 16), x, headTop + 28);
    const tag = isSender ? "sender" : addr && addr.toLowerCase() === called ? "called" : "";
    if (tag) {
      g.fillStyle = isSender ? INK : MUTED;
      g.font = `600 18px ${BODY}`;
      g.fillText(tag, x, headTop + 84);
    }
    g.textAlign = "left";
  }

  // arrows
  if (!shown.length) {
    g.fillStyle = MUTED;
    g.font = `600 28px ${BODY}`;
    g.textAlign = "center";
    g.fillText("No token movements in this transaction", W / 2, rowsTop + rowH / 2);
    g.textAlign = "left";
  }
  shown.forEach((a, i) => {
    const y = rowsTop + i * rowH + rowH / 2 + 12;
    const x1 = cx(laneOf(a.from)), x2 = cx(laneOf(a.to));
    // step number
    g.fillStyle = "#F1F5F9";
    g.beginPath();
    g.arc(90, y - 12, 20, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = MUTED;
    g.font = `700 18px ${BODY}`;
    g.textAlign = "center";
    g.fillText(String(i + 1), 90, y - 12);
    g.strokeStyle = a.color;
    g.fillStyle = a.color;
    g.lineWidth = 3;
    g.setLineDash(a.dashed ? [12, 9] : []);
    if (Math.abs(x2 - x1) < 1) {
      // to itself: a small loop on the right of the lifeline
      const r = Math.min(26, colW / 4);
      g.beginPath();
      g.moveTo(x1, y - 22);
      g.bezierCurveTo(x1 + r * 3, y - 22, x1 + r * 3, y + 14, x1 + 6, y + 14);
      g.stroke();
      g.setLineDash([]);
      head(g, x1 + 6, y + 14, Math.PI);
      g.font = `700 20px ${BODY}`;
      g.textAlign = "left";
      g.fillText(fit1(g, a.text, Math.max(120, Math.min(420, W - 60 - (x1 + r * 3 + 10)))), x1 + r * 3 + 10, y - 4);
    } else {
      const dir = x2 > x1 ? 1 : -1;
      g.beginPath();
      g.moveTo(x1, y);
      g.lineTo(x2 - dir * 14, y);
      g.stroke();
      g.setLineDash([]);
      head(g, x2, y, dir > 0 ? 0 : Math.PI);
      g.beginPath();
      g.arc(x1, y, 6, 0, Math.PI * 2);
      g.fill();
      // the label above the arrow, centred, kept on the canvas
      g.font = `700 21px ${BODY}`;
      const room = Math.max(180, Math.abs(x2 - x1) - 20);
      const text = fit1(g, a.text, Math.min(room, 600));
      const tw = g.measureText(text).width;
      const mid = Math.min(W - 40 - tw / 2, Math.max(lx + tw / 2, (x1 + x2) / 2));
      g.fillStyle = "rgba(255,255,255,.92)";
      g.fillRect(mid - tw / 2 - 8, y - 42, tw + 16, 30);
      g.fillStyle = a.color;
      g.textAlign = "center";
      g.fillText(text, mid, y - 27);
    }
    g.textAlign = "left";
  });
  if (hidden > 0) {
    g.fillStyle = MUTED;
    g.font = `600 22px ${BODY}`;
    g.fillText(`+${hidden} more movement${hidden === 1 ? "" : "s"} not drawn`, lx, rowsTop + rowsH + 24);
  }

  g.strokeStyle = LINE;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(70, H - 90);
  g.lineTo(W - 70, H - 90);
  g.stroke();
  g.fillStyle = FAINT;
  g.font = `500 22px ${BODY}`;
  g.fillText("Drawn from the chain by code · Ines, Onchain Desk · AgentFloor", 70, H - 50);
  return cv;
}

function head(g: CanvasRenderingContext2D, x: number, y: number, angle: number) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-18, -9);
  g.lineTo(-18, 9);
  g.closePath();
  g.fill();
  g.restore();
}

// ---------------------------------------------------------------------------------------------
// Fact card

const FACT_FOOTER = "Facts and red flags from public chain data. Not financial advice, not an audit. Mei, Onchain Desk · AgentFloor · agentfloor.works";

/** Mei's shareable card: the facts, the red flags and the reassurances the automated checks found. */
export async function factCard(o: { title: string; subtitle: string; readAt: string | null; rows: [string, string][]; flags: string[]; reassurances: string[] }): Promise<HTMLCanvasElement> {
  await fonts();
  const W = 1200, H = 1500, X = 80, CW = W - 2 * X;
  const [cv, g] = canvas(W, H);
  const rowsIn = (Array.isArray(o.rows) ? o.rows : []).filter((r) => Array.isArray(r) && (clean(r[0]) || clean(r[1])));
  const flagsIn = (Array.isArray(o.flags) ? o.flags : []).map(clean).filter(Boolean);
  const goodIn = (Array.isArray(o.reassurances) ? o.reassurances : []).map(clean).filter(Boolean);

  // accent bar and title
  g.fillStyle = INK;
  g.fillRect(0, 0, W, 14);
  g.font = `700 58px ${FONT}`;
  const title = wrap(g, clean(o.title) || "Chain facts", CW, 2);
  let y = 96;
  g.fillStyle = INK;
  title.forEach((l) => {
    g.fillText(l, X, y);
    y += 68;
  });
  g.fillStyle = MUTED;
  g.font = `500 28px ${BODY}`;
  if (clean(o.subtitle)) {
    g.fillText(fit1(g, clean(o.subtitle), CW), X, y);
    y += 40;
  }
  y += 24;

  // measure everything, then trim the longest list until it fits above the footer
  const keyW = 330, valW = CW - keyW - 40, itemW = CW - 40;
  const limit = H - 210;
  g.font = `700 27px ${BODY}`;
  let rows = rowsIn.slice(0, 12).map(([k, v]) => ({ k: clean(k), v: wrap(g, clean(v) || "-", valW, 2) }));
  g.font = `500 26px ${BODY}`;
  let flags = flagsIn.slice(0, 8).map((f) => wrap(g, f, itemW, 2));
  let good = goodIn.slice(0, 8).map((f) => wrap(g, f, itemW, 2));
  const rowH = (r: { v: string[] }) => 22 + r.v.length * 36;
  const listH = (l: string[][]) => 56 + (l.length ? l.reduce((s, x) => s + x.length * 34 + 16, 0) : 50);
  const total = () => (rows.length ? rows.reduce((s, r) => s + rowH(r), 0) + 30 : 0) + listH(flags) + 26 + listH(good) + (flagsIn.length > flags.length ? 34 : 0) + (goodIn.length > good.length ? 34 : 0) + (rowsIn.length > rows.length ? 34 : 0);
  while (total() > limit - y) {
    const sizes = [rows.length * 1.2, flags.length, good.length];
    const i = sizes.indexOf(Math.max(...sizes));
    if (sizes[i] <= 0) break;
    if (i === 0) rows = rows.slice(0, -1);
    else if (i === 1) flags = flags.slice(0, -1);
    else good = good.slice(0, -1);
  }

  // facts table
  rows.forEach((r, i) => {
    const h = rowH(r);
    if (i % 2 === 0) {
      g.fillStyle = "#F8FAFC";
      round(g, X - 16, y, CW + 32, h, 12);
      g.fill();
    }
    g.fillStyle = MUTED;
    g.font = `600 25px ${BODY}`;
    g.fillText(fit1(g, r.k, keyW), X, y + 11 + 18);
    g.fillStyle = INK;
    g.font = `700 27px ${BODY}`;
    r.v.forEach((l, j) => g.fillText(l, X + keyW + 40, y + 11 + 18 + j * 36));
    y += h;
  });
  if (rowsIn.length > rows.length) {
    g.fillStyle = FAINT;
    g.font = `500 22px ${BODY}`;
    g.fillText(`+${rowsIn.length - rows.length} more facts in the kit`, X, y + 18);
    y += 34;
  }
  if (rows.length) y += 30;

  const list = (heading: string, color: string, items: string[][], all: number) => {
    g.fillStyle = color;
    g.font = `700 34px ${FONT}`;
    g.fillText(heading, X, y + 24);
    y += 56;
    g.font = `500 26px ${BODY}`;
    if (!items.length) {
      g.fillStyle = MUTED;
      g.fillText(all ? "See the kit for the full list" : "None found by the automated checks", X + 40, y + 17);
      y += 50;
    }
    for (const lines of items) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(X + 10, y + 17, 8, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = INK;
      lines.forEach((l, j) => g.fillText(l, X + 40, y + 17 + j * 34));
      y += lines.length * 34 + 16;
    }
    if (all > items.length && items.length) {
      g.fillStyle = FAINT;
      g.font = `500 22px ${BODY}`;
      g.fillText(`+${all - items.length} more in the kit`, X + 40, y + 12);
      y += 34;
    }
  };
  list("Red flags", RED, flags, flagsIn.length);
  y += 26;
  list("Reassurances", GREEN, good, goodIn.length);

  // read time and footer
  g.strokeStyle = LINE;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(X, H - 170);
  g.lineTo(W - X, H - 170);
  g.stroke();
  const when = utcStamp(o.readAt);
  g.fillStyle = MUTED;
  g.font = `600 24px ${BODY}`;
  g.fillText(when ? `Read from the chain ${when}` : "Read time not recorded", X, H - 136);
  g.fillStyle = FAINT;
  g.font = `500 22px ${BODY}`;
  wrap(g, FACT_FOOTER, CW, 3).forEach((l, i) => g.fillText(l, X, H - 96 + i * 30));
  return cv;
}
