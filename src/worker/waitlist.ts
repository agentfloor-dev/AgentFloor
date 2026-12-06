// Launch Studio level 2: a real waitlist on a published landing page. The page itself runs in a locked
// sandbox with no network, so when its sign-up form is sent it only tells the frame around it (ours, on the
// pages origin) the email typed; the frame asks for a clear yes in its own panel and saves it. The page's
// owner sees the list in the office, downloads it as a CSV for their email tool, removes anyone, or clears
// it. Whoever joined can take their email off from the same browser. Limits: a few joins an hour per
// network, 5,000 per page; the list goes with the page, and anything older than 180 days goes anyway.
import type { Context } from "hono";
import type { ApiError } from "../shared/api";
import { WAITLIST, waitlistJoinSchema, waitlistLeaveSchema, type WaitlistRes, type WaitlistRow } from "../shared/launchday";
import type { Env } from "./env";
import { clientNet, secret } from "./http";
import { randomId, sha256Hex } from "./token";

type C = Context<{ Bindings: Env }>;

let ready = false;
export async function ensureWaitlist(db: D1Database) {
  if (ready) return;
  await db.prepare("ALTER TABLE pages ADD COLUMN waitlist TEXT").run().catch(() => {});
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS waitlist (slug TEXT NOT NULL, email TEXT NOT NULL, email_key TEXT NOT NULL, code_hash TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE (slug, email_key))"),
    db.prepare("CREATE INDEX IF NOT EXISTS waitlist_by_ip ON waitlist (ip_key, created_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS waitlist_by_time ON waitlist (created_at)"),
  ]);
  ready = true;
}

/** The waitlist's settings on a page ({ name } when it's on), or null. */
export function waitlistOf(row: { kind: string; waitlist?: string | null }): { name: string } | null {
  if (row.kind !== "site" || !row.waitlist) return null;
  try {
    const w = JSON.parse(row.waitlist) as { name?: unknown };
    return { name: typeof w.name === "string" ? w.name.slice(0, 60) : "" };
  } catch {
    return null;
  }
}

const nowS = () => Math.floor(Date.now() / 1000);
const codeHash = (env: Env, code: string) => sha256Hex(`${secret(env)}:waitlist:${code}`);

export async function setWaitlist(env: Env, slug: string, on: boolean, name: string): Promise<void> {
  await ensureWaitlist(env.DB);
  await env.DB.prepare("UPDATE pages SET waitlist = ? WHERE slug = ?").bind(on ? JSON.stringify({ name }) : null, slug).run();
}

export async function listWaitlist(env: Env, slug: string, on: boolean, name: string): Promise<WaitlistRes> {
  await ensureWaitlist(env.DB);
  const rows = await env.DB.prepare(`SELECT email, created_at AS at FROM waitlist WHERE slug = ? ORDER BY created_at ASC LIMIT ${WAITLIST.perPage}`).bind(slug).all<WaitlistRow>();
  const list = rows.results ?? [];
  return { on, name, count: list.length, rows: list };
}

export async function removeFromWaitlist(env: Env, slug: string, email: string): Promise<boolean> {
  await ensureWaitlist(env.DB);
  const r = await env.DB.prepare("DELETE FROM waitlist WHERE slug = ? AND email_key = ?").bind(slug, email.trim().toLowerCase()).run();
  return (r.meta.changes ?? 0) > 0;
}

export async function clearWaitlist(env: Env, slug: string): Promise<void> {
  await ensureWaitlist(env.DB);
  await env.DB.prepare("DELETE FROM waitlist WHERE slug = ?").bind(slug).run();
}

export async function cleanupWaitlist(env: Env, now = nowS()): Promise<void> {
  await ensureWaitlist(env.DB);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM waitlist WHERE slug NOT IN (SELECT slug FROM pages)"),
    env.DB.prepare("DELETE FROM waitlist WHERE created_at < ?").bind(now - WAITLIST.keepDays * 86400),
  ]);
}

/** POST from the frame around a published page (same origin as the frame, nothing else). */
export async function joinWaitlist(c: C, slug: string, pagesOrigin: string): Promise<Response> {
  if (c.req.header("Origin") !== pagesOrigin) return c.json<ApiError>({ error: "Not allowed.", code: "invalid" }, 403);
  if (Number(c.req.header("Content-Length") ?? 0) > 1000) return c.json<ApiError>({ error: "That request is too large.", code: "invalid" }, 413);
  const parsed = waitlistJoinSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json<ApiError>({ error: "Check the email address, and tick the box to say yes.", code: "invalid" }, 400);
  await ensureWaitlist(c.env.DB);
  const ipKey = `ip:${(await sha256Hex(`${secret(c.env)}:ip:${clientNet(c)}`)).slice(0, 32)}`;
  const now = nowS();
  const recent = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM waitlist WHERE ip_key = ? AND created_at > ?").bind(ipKey, now - 3600).first<{ n: number }>();
  if ((recent?.n ?? 0) >= WAITLIST.perHour) return c.json<ApiError>({ error: "That's a lot of sign-ups from here. Try again in an hour.", code: "invalid" }, 429);
  const total = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM waitlist WHERE slug = ?").bind(slug).first<{ n: number }>();
  if ((total?.n ?? 0) >= WAITLIST.perPage) return c.json<ApiError>({ error: "This waitlist is full.", code: "invalid" }, 409);
  const email = parsed.data.email.trim();
  const code = randomId(24);
  // joining again from another browser gives that browser the way to leave; the first date stays
  await c.env.DB.prepare(
    "INSERT INTO waitlist (slug, email, email_key, code_hash, ip_key, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(slug, email_key) DO UPDATE SET code_hash = excluded.code_hash",
  )
    .bind(slug, email, email.toLowerCase(), await codeHash(c.env, code), ipKey, now)
    .run();
  return c.json({ ok: true, code });
}

/** Whoever joined takes their email off (the code their browser kept when they joined). */
export async function leaveWaitlist(c: C, slug: string, pagesOrigin: string): Promise<Response> {
  if (c.req.header("Origin") !== pagesOrigin) return c.json<ApiError>({ error: "Not allowed.", code: "invalid" }, 403);
  const parsed = waitlistLeaveSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json<ApiError>({ error: "Invalid request.", code: "invalid" }, 400);
  await ensureWaitlist(c.env.DB);
  await c.env.DB.prepare("DELETE FROM waitlist WHERE slug = ? AND code_hash = ?").bind(slug, await codeHash(c.env, parsed.data.code)).run();
  return c.json({ ok: true });
}

// ---- in the page and in the frame ----------------------------------------------------------------------

/**
 * Inside the sandboxed page: a form with an email field doesn't go anywhere, it tells the frame the
 * email (capture phase, before the page's own script shows a pretend "thanks"), and shows the real
 * result when the frame answers.
 */
export const WAITLIST_PAGE_SCRIPT =
  "<script>(function(){var form=null;document.addEventListener('submit',function(e){var f=e.target;if(!f||!f.querySelector)return;var em=f.querySelector('input[type=email],input[name*=mail i],input[id*=mail i],input[placeholder*=mail i]');if(!em)return;e.preventDefault();e.stopImmediatePropagation();form=f;try{parent.postMessage({afJoin:String(em.value||'').slice(0,254)},'*')}catch(x){}},true);addEventListener('message',function(e){if(e.source!==parent||!e.data||!e.data.afJoined||!form)return;var p=document.createElement('p');p.setAttribute('role','status');p.style.cssText='font-weight:600;margin:12px 0';p.textContent=\"You're on the list. You'll get an email when it launches.\";form.replaceWith(p);form=null})})();</script>";

export const WAITLIST_CSS = `#wl{position:fixed;left:50%;bottom:48px;transform:translateX(-50%);width:min(380px,calc(100% - 24px));background:#fff;color:#0F172A;border-radius:16px;box-shadow:0 20px 50px rgba(15,23,42,.35);padding:18px 18px 14px;font:500 14px/1.45 system-ui,sans-serif;display:none;z-index:30}
#wl.on{display:block}#wl h2{margin:0 0 6px;font:700 17px system-ui,sans-serif}#wl input[type=email]{width:100%;box-sizing:border-box;font:500 15px system-ui;padding:9px 10px;border:1px solid #CBD5E1;border-radius:9px;margin:6px 0 10px}
#wl label{display:flex;gap:8px;align-items:flex-start;font-size:13px;color:#334155}#wl label input{margin-top:3px}#wl .row{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
#wl button{font:700 14px system-ui;border:0;border-radius:9px;padding:9px 14px;cursor:pointer}#wl .go{background:#0F172A;color:#fff}#wl .no{background:#F1F5F9;color:#334155}#wl .msg{color:#B91C1C;font-size:13px;min-height:1em;margin-top:6px}
#wl .small{font-size:12px;color:#64748B;margin-top:8px}#wl .done{display:none}#wl.ok .ask{display:none}#wl.ok .done{display:block}`;

export const waitlistPanel = (name: string) =>
  `<div id="wl" role="dialog" aria-label="Join the waitlist"><div class="ask"><h2>Join the waitlist${name ? ` for ${name.replace(/[<>&"]/g, "")}` : ""}</h2>
<input type="email" required maxlength="254" aria-label="Your email" placeholder="you@email.com">
<label><input type="checkbox" class="yes"> Email me when it launches. The maker of this page gets my email for that, nothing else, and I can take it off any time.</label>
<div class="msg"></div><div class="row"><button class="no" type="button">Not now</button><button class="go" type="button">Join</button></div></div>
<div class="done"><h2>You're on the list</h2><p>You'll get an email when it launches.</p><div class="row"><button class="leave no" type="button">Take my email off</button><button class="close go" type="button">Done</button></div></div>
<div class="small">Saved by AgentFloor for the maker of this page. It's deleted with the page, and after 180 days at the latest.</div></div>`;

/** The frame's script: the page's form opens our panel; a clear yes saves the email; the same browser can leave. */
export const waitlistScript = (slug: string) => `(function(){
var S=${JSON.stringify(slug)},f=document.querySelector("iframe"),p=document.getElementById("wl"),em=p.querySelector("input[type=email]"),yes=p.querySelector(".yes"),msg=p.querySelector(".msg"),K="af-wl-"+S;
function close(){p.classList.remove("on")}
addEventListener("message",function(e){if(e.source!==f.contentWindow||!e.data||typeof e.data.afJoin!=="string")return;em.value=e.data.afJoin;yes.checked=false;msg.textContent="";p.classList.remove("ok");p.classList.add("on");(em.value?yes:em).focus()});
p.querySelector(".no").addEventListener("click",close);p.querySelector(".close").addEventListener("click",close);
p.querySelector(".go").addEventListener("click",function(){if(!yes.checked){msg.textContent="Tick the box to say yes first.";return}
fetch("/p/"+S+"/join",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:em.value.trim(),consent:true})}).then(function(r){return r.json().then(function(d){return{ok:r.ok,d:d}})}).then(function(x){
if(!x.ok){msg.textContent=x.d.error||"That didn't work.";return}try{localStorage.setItem(K,x.d.code)}catch(e){}p.classList.add("ok");try{f.contentWindow.postMessage({afJoined:true},"*")}catch(e){}}).catch(function(){msg.textContent="That didn't work. Try again."})});
p.querySelector(".leave").addEventListener("click",function(){var code="";try{code=localStorage.getItem(K)||""}catch(e){}if(!code){close();return}
fetch("/p/"+S+"/leave",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code:code})}).then(function(){try{localStorage.removeItem(K)}catch(e){}p.querySelector(".done h2").textContent="Your email is off the list";p.querySelector(".done p").textContent="Nothing was kept.";p.querySelector(".leave").style.display="none"}).catch(function(){})});
})();`;
