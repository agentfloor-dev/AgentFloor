// The arcade: online high scores for games published from Game Studio. The game itself runs in a locked
// sandbox with no network, so it only tells the page around it (our frame on the pages origin) its score
// when a round ends; the frame shows the board and asks for a name. Names follow the leaderboard's
// nickname rules. Scores come from the visitor's browser, so they're casual: kept fair by limits (one
// network, a few dozen a hour), not proof. The page's owner can clear the board from the office.
import type { Context } from "hono";
import type { ApiError } from "../shared/api";
import { cleanNick, nickProblem } from "../shared/community";
import { GAME_SCORES, gameScoreSchema, type GameScore } from "../shared/gamestudio";
import type { Env } from "./env";
import { clientNet, secret } from "./http";
import { isBlocked } from "./images";
import { sha256Hex } from "./token";

type C = Context<{ Bindings: Env }>;

let ready = false;
async function ensure(db: D1Database) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS game_scores (slug TEXT NOT NULL, name TEXT NOT NULL, name_key TEXT NOT NULL, score INTEGER NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS game_scores_by_slug ON game_scores (slug, score DESC)"),
    db.prepare("CREATE INDEX IF NOT EXISTS game_scores_by_ip ON game_scores (ip_key, created_at)"),
  ]);
  ready = true;
}

/** The board: each name's best, highest first (a tie goes to whoever got there first). */
export async function topScores(env: Env, slug: string): Promise<GameScore[]> {
  await ensure(env.DB);
  const rows = await env.DB.prepare(
    `SELECT name, MAX(score) AS score, MIN(created_at) AS at FROM game_scores WHERE slug = ? GROUP BY name_key ORDER BY score DESC, at ASC LIMIT ${GAME_SCORES.top}`,
  )
    .bind(slug)
    .all<{ name: string; score: number }>();
  return (rows.results ?? []).map((r) => ({ name: r.name, score: r.score }));
}

export async function clearScores(env: Env, slug: string): Promise<void> {
  await ensure(env.DB);
  await env.DB.prepare("DELETE FROM game_scores WHERE slug = ?").bind(slug).run();
}

export async function cleanupScores(env: Env, now = Date.now()): Promise<void> {
  await ensure(env.DB);
  // scores of pages that are gone, and anything older than 120 days
  await env.DB.batch([
    env.DB.prepare("DELETE FROM game_scores WHERE slug NOT IN (SELECT slug FROM pages)"),
    env.DB.prepare("DELETE FROM game_scores WHERE created_at < ?").bind(Math.floor(now / 1000) - 120 * 86400),
  ]);
}

/** POST from the frame around a published game (same origin as the frame, nothing else). */
export async function postScore(c: C, slug: string, pagesOrigin: string): Promise<Response> {
  const origin = c.req.header("Origin");
  if (origin !== pagesOrigin) return c.json<ApiError>({ error: "Not allowed.", code: "invalid" }, 403);
  if (Number(c.req.header("Content-Length") ?? 0) > 2000) return c.json<ApiError>({ error: "That request is too large.", code: "invalid" }, 413);
  const parsed = gameScoreSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json<ApiError>({ error: "Invalid request.", code: "invalid" }, 400);
  const name = cleanNick(parsed.data.name);
  const problem = nickProblem(name) ?? (isBlocked(name) ? "Pick a friendlier name." : null);
  if (problem) return c.json<ApiError>({ error: problem, code: "invalid" }, 400);
  await ensure(c.env.DB);
  const ipKey = `ip:${(await sha256Hex(`${secret(c.env)}:ip:${clientNet(c)}`)).slice(0, 32)}`;
  const now = Math.floor(Date.now() / 1000);
  const recent = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM game_scores WHERE ip_key = ? AND created_at > ?").bind(ipKey, now - 3600).first<{ n: number }>();
  if ((recent?.n ?? 0) >= GAME_SCORES.perHour) return c.json<ApiError>({ error: "That's a lot of high scores! Try again in an hour.", code: "invalid" }, 429);
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO game_scores (slug, name, name_key, score, ip_key, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(slug, name, name.toLowerCase(), parsed.data.score, ipKey, now),
    // keep the best few dozen per game
    c.env.DB.prepare(`DELETE FROM game_scores WHERE slug = ? AND rowid NOT IN (SELECT rowid FROM game_scores WHERE slug = ? ORDER BY score DESC, created_at ASC LIMIT ${GAME_SCORES.keep})`).bind(slug, slug),
  ]);
  const top = await topScores(c.env, slug);
  const rank = top.findIndex((t) => t.name.toLowerCase() === name.toLowerCase() && t.score >= parsed.data.score);
  return c.json({ top, rank: rank >= 0 ? rank + 1 : null });
}

// ---- the frame's board (served on the pages origin, around a published game) ----------------------------

export const ARCADE_CSS = `.bar button.hs{font:600 12px system-ui,sans-serif;background:#FDE68A;color:#1E1B33;border:0;border-radius:999px;padding:4px 10px;cursor:pointer}
#hs{position:fixed;right:12px;bottom:44px;width:min(320px,calc(100% - 24px));background:#1E1B33;color:#E9E3FA;border-radius:14px;box-shadow:0 18px 40px rgba(0,0,0,.35);padding:14px 16px;font:500 13px/1.4 system-ui,sans-serif;display:none}
#hs.on{display:block}#hs h2{margin:0 0 8px;font:800 14px ui-monospace,Menlo,monospace;color:#FDE68A;letter-spacing:1px}
#hs ol{margin:0;padding:0;list-style:none}#hs li{display:flex;justify-content:space-between;gap:10px;padding:3px 0;font:600 13px ui-monospace,Menlo,monospace}#hs li b{color:#A7F3D0;font-weight:700}#hs li.me{color:#FDE68A}
#hs .empty{color:#A79FD0}#hs form{display:none;margin-top:10px;gap:6px;flex-wrap:wrap;align-items:center}#hs form.on{display:flex}
#hs form p{margin:0;width:100%;font-weight:700;color:#fff}#hs input{flex:1;min-width:0;font:600 13px system-ui;padding:6px 8px;border-radius:8px;border:0}
#hs form button,#hs .x{font:700 12px system-ui;border:0;border-radius:8px;padding:7px 10px;cursor:pointer;background:#A7F3D0;color:#1E1B33}
#hs .x{position:absolute;right:10px;top:10px;background:transparent;color:#A79FD0;font-size:16px;padding:0 4px}#hs .msg{width:100%;color:#FCA5A5;font-size:12px}
#hs .note{margin-top:8px;color:#A79FD0;font-size:11px}`;

export const arcadePanel = () =>
  `<div id="hs" role="dialog" aria-label="High scores"><button class="x" type="button" aria-label="Close">×</button><h2>HIGH SCORES</h2><ol></ol>
<form><p></p><input name="n" maxlength="20" minlength="3" required placeholder="Your name (3 to 20 letters)" aria-label="Your name"><button type="submit">Save</button><span class="msg"></span></form>
<div class="note">Scores come from players' browsers. Don't use your real name.</div></div>`;

/** The frame's script: load the board, pass the top 3 into the game, and offer a name when a round ends. */
export const arcadeScript = (slug: string) => `(function(){
var S=${JSON.stringify(slug)},f=document.querySelector("iframe"),p=document.getElementById("hs"),ol=p.querySelector("ol"),fm=p.querySelector("form"),msg=fm.querySelector(".msg"),inp=fm.querySelector("input"),top=[],pend=0,me="";
try{inp.value=localStorage.getItem("af-arcade-name")||""}catch(e){}
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function render(){ol.textContent="";if(!top.length){ol.appendChild(el("li","empty","No scores yet. Be the first!"));return}
top.forEach(function(t,i){var li=el("li",t.name===me?"me":"");li.appendChild(el("span","",(i+1)+". "+t.name));li.appendChild(el("b","",String(t.score)));ol.appendChild(li)})}
function send(){try{f.contentWindow.postMessage({afBoard:top.slice(0,3)},"*")}catch(e){}}
function load(){fetch("/p/"+S+"/scores").then(function(r){return r.json()}).then(function(d){top=d.top||[];render();send()}).catch(function(){})}
document.querySelector(".bar button.hs").addEventListener("click",function(){p.classList.toggle("on")});
p.querySelector(".x").addEventListener("click",function(){p.classList.remove("on")});
addEventListener("message",function(e){if(e.source!==f.contentWindow)return;var d=e.data||{};
if(d.afReady)send();
if(typeof d.afScore==="number"&&d.afScore>0){var n=Math.floor(d.afScore),low=top.length<${GAME_SCORES.top}?0:top[top.length-1].score;if(n<=low)return;for(var i=0;i<top.length;i++)if(top[i].name===me&&n<=top[i].score)return;
pend=n;fm.querySelector("p").textContent="You scored "+n+"! Put your name on the board:";msg.textContent="";fm.classList.add("on");p.classList.add("on")}});
fm.addEventListener("submit",function(e){e.preventDefault();if(!pend)return;var name=inp.value.trim();
fetch("/p/"+S+"/scores",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:name,score:pend})}).then(function(r){return r.json().then(function(d){return{ok:r.ok,d:d}})}).then(function(x){
if(!x.ok){msg.textContent=x.d.error||"That didn't work.";return}try{localStorage.setItem("af-arcade-name",name)}catch(e){}me=name;pend=0;top=x.d.top||[];fm.classList.remove("on");render();send()}).catch(function(){msg.textContent="That didn't work. Try again."})});
render();load();
})();`;
