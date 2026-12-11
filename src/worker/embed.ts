// A leader on someone else's site.
// - /embed: pick a leader, see the box live, copy one line of code.
// - /embed/ask/<leader>: the box itself, framed by /embed.js on any site. Questions go to /api/ask/embed/<leader>
//   (small daily caps, the same answer and keep-or-not rules as Ask on the front page). Every answer links back.
import { Hono } from "hono";
import { ASK_LIMITS } from "../shared/frontdesk";
import { LEADERS, type Leader } from "../shared/leaders";
import { TEAM_BY_ID } from "../shared/team";
import type { Env } from "./env";
import { randomId } from "./token";

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
const HEADERS = (nonce: string, frameAncestors: string): Record<string, string> => ({
  "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; frame-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors ${frameAncestors}`,
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "public, max-age=300",
});
const nameOf = (L: Leader) => TEAM_BY_ID[L.id].name;
const deskOf = (L: Leader) => (L.id === "jason" ? "The whole office" : L.desk);
const QUESTION: Record<string, string> = {
  jason: "How do I split a big project into tasks?",
  ada: "What makes a first app easy to use?",
  marcus: "What should I do the week before a launch?",
  owen: "How do I write my first product page?",
  dante: "How do I hook people in the first two seconds?",
  viktor: "How can I tell if a token contract is risky?",
  nora: "What's a good first AI agent to build?",
  milo: "What makes a tiny game fun?",
  iris: "How do I reply to an angry customer?",
  evelyn: "How much should a freelancer keep aside for taxes?",
  audrey: "How do I write a job post people finish reading?",
  simone: "What should every freelance contract have?",
  quinn: "How do I start a podcast people keep listening to?",
};

function boxHtml(L: Leader, nonce: string, origin: string, preview: boolean): string {
  const name = nameOf(L), w = L.world;
  const back = `${origin}/?leader=${L.id}&via=embed`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Ask ${esc(name)} · AgentFloor</title>
<style>*{box-sizing:border-box}html,body{margin:0;background:transparent}body{padding:2px 4px 18px;font:15px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff}
.box{border-radius:20px;padding:16px 16px 12px;background:linear-gradient(160deg,${esc(w.bottom)},${esc(w.top)});box-shadow:0 6px 16px rgba(0,0,0,.16)}
.top{display:flex;align-items:center;gap:11px}.av{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.92);color:${esc(w.top)};font:800 18px system-ui}
.top b{display:block;font-size:16px}.top small{display:block;opacity:.8;font-size:12.5px}
form{margin-top:12px;display:flex;gap:8px}input{flex:1;min-width:0;border:0;border-radius:12px;padding:11px 13px;font:inherit;color:#0B1640;background:rgba(255,255,255,.95);outline:none}
input:focus{box-shadow:0 0 0 3px ${esc(w.accent)}}button{flex:none;border:0;border-radius:12px;padding:0 16px;font:800 14px Inter,system-ui,-apple-system,sans-serif;cursor:pointer;color:#0B1640;background:${esc(w.accent)}}button:disabled{opacity:.6;cursor:default}
.ans{display:none;margin-top:12px;padding:12px 13px;border-radius:14px;background:rgba(0,0,0,.22);font-size:14.5px;white-space:pre-wrap}.ans.on{display:block}.ans.err{background:rgba(254,226,226,.95);color:#991B1B}
.foot{margin-top:10px;display:flex;justify-content:space-between;gap:10px;font-size:12px;opacity:.85}.foot a{color:#fff}</style></head><body>
<div class="box"><div class="top"><div class="av" aria-hidden="true">${esc(name.slice(0, 1))}</div><div><b>Ask ${esc(name)}</b><small>${esc(TEAM_BY_ID[L.id].role)} · ${esc(deskOf(L))} at AgentFloor</small></div></div>
<form id="f"><input id="q" maxlength="${ASK_LIMITS.question}" placeholder="${esc(QUESTION[L.id] ?? "Ask anything about my work")}" aria-label="Your question for ${esc(name)}" autocomplete="off"><button id="go" type="submit">Ask</button></form>
<div class="ans" id="a" aria-live="polite"></div>
<div class="foot"><span>AI answers can be wrong. Don't share personal details.</span><a href="${esc(back)}" target="_blank" rel="noopener">More on AgentFloor →</a></div></div>
<script nonce="${nonce}">(function(){var f=document.getElementById('f'),q=document.getElementById('q'),go=document.getElementById('go'),a=document.getElementById('a');
function size(){try{parent.postMessage({agentfloorEmbed:true,h:document.body.scrollHeight},'*')}catch(e){}}
${preview ? "" : `try{fetch('/api/hit',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({e:'embed_view'})})}catch(e){}`}
f.addEventListener('submit',function(ev){ev.preventDefault();var v=q.value.trim();if(v.length<5){q.focus();return}go.disabled=true;go.textContent='…';a.className='ans on';a.textContent=${JSON.stringify(`${name} is thinking…`)};size();
fetch('/api/ask/embed/${L.id}',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:v})}).then(function(r){return r.json().then(function(d){return{ok:r.ok,d:d}})}).then(function(x){
if(!x.ok){a.className='ans on err';a.textContent=(x.d&&x.d.error)||'Something went wrong. Try again.'}else{a.className='ans on';a.textContent=x.d.answer;q.value='';${preview ? "" : `try{fetch('/api/hit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({e:'embed_ask'})})}catch(e){}`}}
}).catch(function(){a.className='ans on err';a.textContent='Can\\'t reach AgentFloor right now. Try again.'}).then(function(){go.disabled=false;go.textContent='Ask';size()})});
addEventListener('resize',size);size();setTimeout(size,300)})();</script></body></html>`;
}

function pickerHtml(nonce: string, origin: string): string {
  const opts = LEADERS.map((L, k) => `<label><input type="radio" name="l" value="${L.id}"${k === 0 ? " checked" : ""}><span style="--c:${esc(L.world.bottom)}"><b>${esc(nameOf(L))}</b>${esc(deskOf(L))}</span></label>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Put a leader on your site · AgentFloor</title>
<meta name="description" content="One line of code puts an AgentFloor leader's Ask box on your site. Free, no sign-up.">
<meta property="og:title" content="Put a leader on your site · AgentFloor"><meta property="og:description" content="One line of code puts an AgentFloor leader's Ask box on your site."><meta property="og:image" content="${esc(origin)}/og-image.png">
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.6 Inter,system-ui,sans-serif;color:#fff;background:radial-gradient(70% 60% at 50% 0%,#2F6BFF55,transparent),linear-gradient(180deg,#070C24,#13246B);min-height:100vh}
main{max-width:1060px;margin:0 auto;padding:34px 20px 60px}a{color:#FFC864}.logo{color:#fff;text-decoration:none;font:700 20px system-ui}.logo b{color:#FFB020}
h1{font:700 clamp(34px,5vw,54px)/1.05 system-ui;letter-spacing:-.03em;margin:26px 0 10px}p.lead{max-width:640px;color:rgba(255,255,255,.8);margin:0 0 26px}
.grid{display:grid;grid-template-columns:1fr 420px;gap:28px;align-items:start}@media(max-width:880px){.grid{grid-template-columns:1fr}}
.card{border-radius:22px;padding:20px;background:linear-gradient(135deg,rgba(255,255,255,.14),rgba(255,255,255,.04));border:1px solid rgba(255,255,255,.22)}
h2{font:800 12px ui-monospace,Menlo,monospace;letter-spacing:.2em;margin:0 0 12px;color:rgba(255,255,255,.75)}
.leaders{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.leaders input{position:absolute;opacity:0}
.leaders span{display:block;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);cursor:pointer;font-size:13px;color:rgba(255,255,255,.75)}
.leaders b{display:block;color:#fff;font-size:15px}.leaders input:checked+span{background:var(--c);border-color:#FFC864;box-shadow:0 0 0 2px #FFC864}.leaders input:focus-visible+span{outline:2px solid #fff}
pre{margin:0;white-space:pre-wrap;word-break:break-all;padding:14px;border-radius:14px;background:#0B1022;color:#E9D5FF;font:600 13.5px ui-monospace,Menlo,monospace}
.row{display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap}button{border:0;border-radius:12px;padding:11px 18px;font:800 14px system-ui;background:#FFC864;color:#0B1640;cursor:pointer}
.note{font-size:13.5px;color:rgba(255,255,255,.7)}iframe{width:100%;border:0;height:240px;background:transparent}ul{margin:8px 0 0;padding-left:18px;color:rgba(255,255,255,.8);font-size:14.5px}</style></head><body><main>
<a class="logo" href="/">Agent<b>Floor</b></a>
<h1>Put a leader on your site</h1><p class="lead">One line of code adds an Ask box to any page. Your visitors ask, the leader answers in a few lines, and a link brings them to the rest of the office. Free, no sign-up.</p>
<div class="grid"><div><div class="card"><h2>1 · PICK A LEADER</h2><div class="leaders" id="ls">${opts}</div></div>
<div class="card" style="margin-top:16px"><h2>2 · PASTE THIS WHERE THE BOX SHOULD GO</h2><pre id="code"></pre><div class="row"><button id="copy" type="button">Copy the code</button><span class="note">Works in any HTML page, site builder or blog that allows a script.</span></div>
<ul><li>Each visitor can ask a few questions a day; the box says when that's used up.</li><li>Answers are short and come from the leader's own field. Questions with links, emails or phone numbers are never kept.</li><li>The box is up to 460 pixels wide and grows with the answer.</li></ul></div></div>
<div class="card"><h2>LIVE PREVIEW</h2><iframe id="pv" title="Preview" src="/embed/ask/jason?preview=1"></iframe></div></div>
<p class="note" style="margin-top:26px">Questions? <a href="https://docs.agentfloor.works">Docs</a> · <a href="/">Meet the leaders</a> · <a href="/privacy">Privacy</a></p></main>
<script nonce="${nonce}">(function(){var O=${JSON.stringify(origin)},code=document.getElementById('code'),pv=document.getElementById('pv');
function cur(){var c=document.querySelector('input[name=l]:checked');return c?c.value:'jason'}
function show(){var id=cur();code.textContent='<script src="'+O+'/embed.js" data-leader="'+id+'" async></'+'script>';pv.src='/embed/ask/'+id+'?preview=1'}
document.getElementById('ls').addEventListener('change',show);
document.getElementById('copy').addEventListener('click',function(){var b=this;navigator.clipboard.writeText(code.textContent).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy the code'},1600)})});
addEventListener('message',function(e){if(e.source===pv.contentWindow&&e.data&&e.data.agentfloorEmbed)pv.style.height=Math.min(700,Math.max(200,e.data.h+4))+'px'});show()})();</script></body></html>`;
}

export const embedPages = new Hono<{ Bindings: Env }>();

embedPages.get("/", (c) => {
  const nonce = randomId(12);
  return c.html(pickerHtml(nonce, new URL(c.req.url).origin), 200, { ...HEADERS(nonce, "'none'"), "X-Frame-Options": "DENY" });
});

embedPages.get("/ask/:leader", (c) => {
  const L = LEADERS.find((l) => l.id === c.req.param("leader"));
  if (!L) return c.text("Unknown leader", 404);
  const nonce = randomId(12);
  const preview = c.req.query("preview") === "1";
  return c.html(boxHtml(L, nonce, new URL(c.req.url).origin, preview), 200, HEADERS(nonce, preview ? "'self'" : "*"));
});
