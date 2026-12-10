// /l/<leader>: the link a visitor shares after picking a leader on the front page. Link previews (X, chats) read
// this page's card image and words; a person is sent straight on to that leader's world. The images are made ahead
// of time, one per leader, in public/meet/cards/ (from .film/posters/leader-cards.mjs).
import { Hono } from "hono";
import { LEADERS } from "../shared/leaders";
import { TEAM_BY_ID } from "../shared/team";
import type { Env } from "./env";

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
const HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "public, max-age=3600",
};

export const leaderCards = new Hono<{ Bindings: Env }>();

leaderCards.get("/:id", (c) => {
  const L = LEADERS.find((l) => l.id === c.req.param("id").toLowerCase());
  if (!L) return c.redirect("/", 302);
  const o = new URL(c.req.url).origin;
  const name = TEAM_BY_ID[L.id].name;
  const to = `/?leader=${L.id}&via=card`;
  const title = `My first task goes to ${name} · AgentFloor`;
  const desc = `${name} runs ${L.desk === "The whole office" ? "the whole office" : L.desk} at AgentFloor: ${L.makes[0].charAt(0).toLowerCase()}${L.makes[0].slice(1)}. Who would you pick?`;
  const img = `${o}/meet/cards/${L.id}.jpg`;
  return c.html(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex,follow">
<meta http-equiv="refresh" content="0;url=${esc(to)}"><link rel="canonical" href="${esc(`${o}/meet`)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="AgentFloor"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(`${o}/l/${L.id}`)}">
<meta property="og:image" content="${esc(img)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(`${name}, ${L.desk}, on the AgentFloor stage`)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="/favicon.svg"></head><body style="font-family:system-ui,sans-serif;background:#0B1640;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0">
<p><a style="color:#FFC864" href="${esc(to)}">Meet ${esc(name)} at AgentFloor</a></p></body></html>`,
    200,
    HEADERS,
  );
});
