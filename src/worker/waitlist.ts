// Launch Studio level 2: a real waitlist on a published landing page. The page itself runs in a locked
// sandbox with no network, so when its sign-up form is sent it only tells the frame around it (ours, on the
// pages origin) the email typed; the frame asks for a clear yes in its own panel and saves it. The page's
// owner sees the list in the office, downloads it as a CSV for their email tool, removes anyone, or clears
// it. Whoever joined can take their email off from the same browser. Limits: a few joins an hour per
// network, 5,000 per page; the list goes with the page, and anything older than 180 days goes anyway.
// Commerce Desk level 2 uses the same list for real pre-orders: our panel asks for the product, variant and
// quantity too, and can send the buyer on to the shop's own checkout link. We never take any money.
import type { Context } from "hono";
import type { ApiError } from "../shared/api";
import { WAITLIST, waitlistJoinSchema, waitlistLeaveSchema, type WaitlistRes, type WaitlistRow } from "../shared/launchday";
import { payLinkOk, preorderConfigSchema, preorderJoinSchema, type PreorderConfig } from "../shared/storefront";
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
  // pre-orders (Commerce Desk level 2)
  for (const col of ["name TEXT", "item TEXT", "variant TEXT", "qty INTEGER"]) await db.prepare(`ALTER TABLE waitlist ADD COLUMN ${col}`).run().catch(() => {});
  ready = true;
}

export interface ListSettings {
  name: string;
  mode: "waitlist" | "preorder";
  preorder: PreorderConfig | null;
}

/** The list's settings on a page (when it's on), or null: a waitlist, or pre-orders with their products. */
export function waitlistOf(row: { kind: string; waitlist?: string | null }): ListSettings | null {
  if (row.kind !== "site" || !row.waitlist) return null;
  try {
    const w = JSON.parse(row.waitlist) as { name?: unknown; preorder?: unknown };
    const name = typeof w.name === "string" ? w.name.slice(0, 60) : "";
    const p = w.preorder ? preorderConfigSchema.safeParse(w.preorder) : null;
    return p?.success ? { name, mode: "preorder", preorder: p.data } : { name, mode: "waitlist", preorder: null };
  } catch {
    return null;
  }
}

const nowS = () => Math.floor(Date.now() / 1000);
const codeHash = (env: Env, code: string) => sha256Hex(`${secret(env)}:waitlist:${code}`);

export async function setWaitlist(env: Env, slug: string, on: boolean, name: string, preorder?: PreorderConfig): Promise<void> {
  await ensureWaitlist(env.DB);
  await env.DB.prepare("UPDATE pages SET waitlist = ? WHERE slug = ?").bind(on ? JSON.stringify(preorder ? { name, preorder } : { name }) : null, slug).run();
}

export async function listWaitlist(env: Env, slug: string, w: ListSettings | null, fallbackName = ""): Promise<WaitlistRes> {
  await ensureWaitlist(env.DB);
  const rows = await env.DB.prepare(`SELECT email, created_at AS at, name, item, variant, qty FROM waitlist WHERE slug = ? ORDER BY created_at ASC LIMIT ${WAITLIST.perPage}`).bind(slug).all<WaitlistRow>();
  const list = rows.results ?? [];
  return { on: !!w, name: w?.name ?? fallbackName, count: list.length, rows: list, mode: w?.mode ?? "waitlist", preorder: w?.preorder ?? null };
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
export async function joinWaitlist(c: C, slug: string, pagesOrigin: string, w: ListSettings): Promise<Response> {
  if (c.req.header("Origin") !== pagesOrigin) return c.json<ApiError>({ error: "Not allowed.", code: "invalid" }, 403);
  if (Number(c.req.header("Content-Length") ?? 0) > 1500) return c.json<ApiError>({ error: "That request is too large.", code: "invalid" }, 413);
  const raw = await c.req.json().catch(() => null);
  let order: { name: string; item: string; variant: string; qty: number } | null = null;
  let parsed: { success: true; data: { email: string } } | { success: false };
  if (w.mode === "preorder" && w.preorder) {
    const p = preorderJoinSchema.safeParse(raw);
    if (!p.success) return c.json<ApiError>({ error: "Check the email address and the quantity, and tick the box to say yes.", code: "invalid" }, 400);
    const item = w.preorder.items.find((i) => i.name === p.data.item);
    if (!item) return c.json<ApiError>({ error: "That product isn't on this page's pre-order list.", code: "invalid" }, 400);
    if (item.variants.length ? !item.variants.includes(p.data.variant) : !!p.data.variant) return c.json<ApiError>({ error: "Pick one of the product's options.", code: "invalid" }, 400);
    order = { name: p.data.name, item: item.name, variant: p.data.variant, qty: p.data.qty };
    parsed = p;
  } else parsed = waitlistJoinSchema.safeParse(raw);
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
  // joining again from another browser gives that browser the way to leave; the first date stays. A
  // pre-order sent again with the same email changes that pre-order (one per email).
  await c.env.DB.prepare(
    `INSERT INTO waitlist (slug, email, email_key, code_hash, ip_key, created_at, name, item, variant, qty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(slug, email_key) DO UPDATE SET code_hash = excluded.code_hash${order ? ", name = excluded.name, item = excluded.item, variant = excluded.variant, qty = excluded.qty" : ""}`,
  )
    .bind(slug, email, email.toLowerCase(), await codeHash(c.env, code), ipKey, now, order?.name || null, order?.item ?? null, order?.variant || null, order?.qty ?? null)
    .run();
  const pay = order ? w.preorder?.items.find((i) => i.name === order!.item)?.pay ?? "" : "";
  return c.json({ ok: true, code, ...(pay && payLinkOk(pay) ? { pay } : {}) });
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
  "<script>(function(){var form=null;document.addEventListener('submit',function(e){var f=e.target;if(!f||!f.querySelector)return;var em=f.querySelector('input[type=email],input[name*=mail i],input[id*=mail i],input[placeholder*=mail i]');if(!em)return;e.preventDefault();e.stopImmediatePropagation();form=f;var pr=f.getAttribute('data-product')||'',ps=f.querySelector('[name*=product i],[data-product]');if(!pr&&ps)pr=ps.value||ps.getAttribute('data-product')||'';try{parent.postMessage({afJoin:String(em.value||'').slice(0,254),afItem:String(pr).slice(0,80)},'*')}catch(x){}},true);addEventListener('message',function(e){if(e.source!==parent||!e.data||!e.data.afJoined||!form)return;var p=document.createElement('p');p.setAttribute('role','status');p.style.cssText='font-weight:600;margin:12px 0';p.textContent=typeof e.data.text==='string'?e.data.text.slice(0,160):\"You're on the list. You'll get an email when it launches.\";form.replaceWith(p);form=null})})();</script>";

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

// ---- pre-orders (Commerce Desk level 2) ----------------------------------------------------------------

export const PREORDER_CSS = `#wl .f{display:block;font-size:13px;color:#334155;margin:4px 0 8px}#wl .f select,#wl .f input{display:block;width:100%;box-sizing:border-box;font:500 15px system-ui;padding:8px 10px;border:1px solid #CBD5E1;border-radius:9px;margin-top:3px;background:#fff;color:#0F172A}
#wl .two{display:grid;grid-template-columns:1fr 92px;gap:8px}#wl .ships{margin:0 0 8px;color:#0F766E;font-weight:600;font-size:13px}#wl .sum{font-weight:700;margin:2px 0 8px}#wl .pay{display:block;text-align:center;background:#0F766E;color:#fff;font:700 15px system-ui;padding:11px 14px;border-radius:10px;text-decoration:none;margin:10px 0 4px}#wl .pay[hidden]{display:none}`;

const safe = (s: string) => s.replace(/[<>&"]/g, "");

/** Our pre-order panel: the product, option and quantity, a name, the email and a clear yes. Nothing is paid here. */
export const preorderPanel = (name: string) =>
  `<div id="wl" role="dialog" aria-label="Pre-order"><div class="ask"><h2>Pre-order${name ? ` from ${safe(name)}` : ""}</h2><p class="ships" hidden></p>
<label class="f">Product<select class="item"></select></label>
<div class="two"><label class="f vwrap">Option<select class="variant"></select></label><label class="f">Quantity<input type="number" class="qty" min="1" max="10" value="1"></label></div>
<label class="f">Your name (optional)<input type="text" class="nm" maxlength="80" autocomplete="name"></label>
<label class="f">Email<input type="email" required maxlength="254" placeholder="you@email.com" autocomplete="email"></label>
<p class="sum"></p>
<label><input type="checkbox" class="yes"> Save my pre-order and email me about it. The maker of this page gets my email and order for that, nothing else, and I can take it off any time. Nothing is paid here.</label>
<div class="msg"></div><div class="row"><button class="no" type="button">Not now</button><button class="go" type="button">Pre-order</button></div></div>
<div class="done"><h2>Your pre-order is saved</h2><p class="dtext">The shop will email you about it.</p><a class="pay" hidden target="_blank" rel="noopener noreferrer"></a><div class="row"><button class="leave no" type="button">Take my pre-order off</button><button class="close go" type="button">Done</button></div></div>
<div class="small">Saved by AgentFloor for the maker of this page. Paying, if you choose to now, happens on the shop's own checkout, not here. Deleted with the page, and after 180 days at the latest.</div></div>`;

/** The frame's script for pre-orders: the page's form opens our panel (picking the product it names), a clear yes saves it. */
export const preorderScript = (slug: string, cfg: PreorderConfig) => `(function(){
var S=${JSON.stringify(slug)},C=${JSON.stringify(cfg).replace(/</g, "\\u003c")},f=document.querySelector("iframe"),p=document.getElementById("wl"),q=function(s){return p.querySelector(s)};
var em=q("input[type=email]"),yes=q(".yes"),msg=q(".msg"),it=q(".item"),va=q(".variant"),vw=q(".vwrap"),qt=q(".qty"),nm=q(".nm"),sum=q(".sum"),pay=q(".pay"),K="af-wl-"+S;
var fmt=function(n){try{return new Intl.NumberFormat("en-US",{style:"currency",currency:C.currency}).format(n)}catch(e){return n.toFixed(2)+" "+C.currency}};
if(C.ships){q(".ships").textContent=C.ships;q(".ships").hidden=false}
C.items.forEach(function(x,i){var o=document.createElement("option");o.value=String(i);o.textContent=x.name+(x.price!=null?" · "+fmt(x.price):"");it.appendChild(o)});
if(C.items.length<2)it.parentNode.style.display="none";
function cur(){return C.items[Number(it.value)||0]}
function opts(){var x=cur();va.textContent="";x.variants.forEach(function(v){var o=document.createElement("option");o.value=v;o.textContent=v;va.appendChild(o)});vw.style.visibility=x.variants.length?"visible":"hidden";total()}
function total(){var x=cur(),n=Math.max(1,Math.min(10,Math.floor(Number(qt.value)||1)));sum.textContent=x.price!=null?n+" × "+fmt(x.price)+" = "+fmt(n*x.price):""}
it.addEventListener("change",opts);qt.addEventListener("input",total);opts();
function close(){p.classList.remove("on")}
function norm(s){return String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()}
addEventListener("message",function(e){if(e.source!==f.contentWindow||!e.data||typeof e.data.afJoin!=="string")return;em.value=e.data.afJoin;var want=norm(e.data.afItem);if(want){for(var i=0;i<C.items.length;i++){var n=norm(C.items[i].name);if(n===want||n.indexOf(want)>=0||want.indexOf(n)>=0){it.value=String(i);break}}}opts();yes.checked=false;msg.textContent="";p.classList.remove("ok");p.classList.add("on");(em.value?yes:em).focus()});
q(".no").addEventListener("click",close);q(".close").addEventListener("click",close);
q(".go").addEventListener("click",function(){if(!yes.checked){msg.textContent="Tick the box to say yes first.";return}var x=cur(),n=Math.max(1,Math.min(10,Math.floor(Number(qt.value)||1)));
fetch("/p/"+S+"/join",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:em.value.trim(),consent:true,name:nm.value.trim(),item:x.name,variant:x.variants.length?va.value:"",qty:n})}).then(function(r){return r.json().then(function(d){return{ok:r.ok,d:d}})}).then(function(r){
if(!r.ok){msg.textContent=r.d.error||"That didn't work.";return}try{localStorage.setItem(K,r.d.code)}catch(e){}
q(".dtext").textContent=n+" × "+x.name+(x.variants.length?" ("+va.value+")":"")+(C.ships?". "+C.ships+".":".")+" The shop will email you about it.";
if(r.d.pay){var h="";try{h=new URL(r.d.pay).hostname.replace(/^www\\./,"")}catch(e){}pay.href=r.d.pay;pay.textContent="Pay now on "+h;pay.hidden=false}else pay.hidden=true;
p.classList.add("ok");try{f.contentWindow.postMessage({afJoined:true,text:"Your pre-order is saved. The shop will email you about it."},"*")}catch(e){}}).catch(function(){msg.textContent="That didn't work. Try again."})});
q(".leave").addEventListener("click",function(){var code="";try{code=localStorage.getItem(K)||""}catch(e){}if(!code){close();return}
fetch("/p/"+S+"/leave",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code:code})}).then(function(){try{localStorage.removeItem(K)}catch(e){}q(".done h2").textContent="Your pre-order is off the list";q(".dtext").textContent="Nothing was kept.";pay.hidden=true;q(".leave").style.display="none"}).catch(function(){})});
})();`;
