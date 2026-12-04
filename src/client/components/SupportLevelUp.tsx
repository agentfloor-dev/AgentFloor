// Support Desk level 2, in the result: the help center online with a chat bubble (its own page, a snippet
// for any site, one click for the sites published from the office), inbox import (paste or CSV), Otto's
// new articles for what customers keep asking, and Jade's weekly report.
import { useEffect, useState } from "react";
import { guessBusiness, HELP_LIMITS, helpEmbed, helpStamp, importMessages, type HelpStats } from "../../shared/helpdesk";
import type { HelpArticle, SupportKit } from "../../shared/supportdesk";
import { api, ApiFailure } from "../api";
import { renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { approval } from "../trust/approval";
import { actions, useStore, type PublishedPage, type Result, type ResultExtra } from "../store";

type Support = Extract<ResultExtra, { kind: "support" }>;
const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");

function saveKit(r: Result, change: Partial<SupportKit>) {
  const cur = useStore.getState().results.find((x) => x.id === r.id)?.extra;
  if (cur?.kind !== "support") return;
  actions.updateExtra(r.id, { ...cur, kit: { ...cur.kit, ...change } });
}

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}

const deskArticles = (kit: SupportKit) =>
  kit.articles.slice(0, HELP_LIMITS.articles).map((a) => ({ title: a.title.slice(0, 140), category: (a.category || "General").slice(0, 40), body: a.body.slice(0, HELP_LIMITS.article) }));
const deskName = (kit: SupportKit) => (kit.deskName ?? guessBusiness(kit.business)).trim().slice(0, 60);
const deskBody = (kit: SupportKit) => ({ business: deskName(kit), greeting: "", color: "#2563EB" as const, articles: deskArticles(kit) });

/** The sites published from this browser (website, app or game) that are still online. */
function publishedSites(results: Result[] = useStore.getState().results): { id: string; title: string; page: PublishedPage }[] {
  const now = Date.now() / 1000;
  return results.flatMap((x) => {
      const ex = x.extra;
      const page = ex && "published" in ex ? (ex.published as PublishedPage | undefined) : undefined;
      return page && page.expiresAt > now ? [{ id: x.id, title: x.title, page }] : [];
    });
}

// ---- the help desk online ------------------------------------------------------------------------

export function HelpDeskBox({ r, ex }: { r: Result; ex: Support }) {
  const kit = ex.kit;
  const desk = kit.desk;
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<HelpStats | null>(null);
  const stamp = helpStamp({ business: deskName(kit), articles: deskArticles(kit), color: "#2563EB", greeting: "" });
  const changed = !!desk && desk.stamp !== stamp;
  const online = !!desk && desk.expiresAt > Date.now() / 1000;
  const results = useStore((s) => s.results);
  const sites = publishedSites(results);
  useEffect(() => {
    if (!desk || !online) return;
    let off = false;
    api.helpStats(desk.slug, desk.token).then((s) => !off && setStats(s.online ? s : null)).catch(() => {});
    return () => {
      off = true;
    };
  }, [desk?.slug, desk?.token, online, kit.report?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const publish = async () => {
    setBusy(true);
    try {
      const res = await api.helpPublish({ visitorId: useStore.getState().visitorId, ...deskBody(kit) });
      saveKit(r, { desk: { slug: res.slug, url: res.url, token: res.token, expiresAt: res.expiresAt, stamp, sites: [] } });
      actions.toast("The help center is online, with Iris's chat bubble.");
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };
  const update = async () => {
    if (!desk) return;
    setBusy(true);
    try {
      const res = await api.helpUpdate(desk.slug, { token: desk.token, ...deskBody(kit) });
      saveKit(r, { desk: { ...desk, url: res.url, expiresAt: res.expiresAt, stamp } });
      actions.toast("The help desk has the new articles now.");
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!desk || !window.confirm("Take the help center and its chat bubble offline? The link and the bubble stop working.")) return;
    setBusy(true);
    try {
      for (const s of publishedSites().filter((x) => desk.sites?.includes(x.page.slug))) await api.helpAttach(s.page.slug, { pageToken: s.page.token, desk: null }).catch(() => {});
      await api.helpDelete(desk.slug, desk.token);
      saveKit(r, { desk: undefined });
      actions.toast("The help desk is offline.");
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };
  const toggleSite = async (s: { title: string; page: PublishedPage }, on: boolean) => {
    if (!desk) return;
    setBusy(true);
    try {
      await api.helpAttach(s.page.slug, { pageToken: s.page.token, desk: on ? desk.slug : null, deskToken: on ? desk.token : undefined });
      const list = new Set(desk.sites ?? []);
      if (on) list.add(s.page.slug);
      else list.delete(s.page.slug);
      saveKit(r, { desk: { ...desk, sites: [...list] } });
      actions.toast(on ? `The chat bubble is on ${s.title.replace(/^[^:]+:\s*/, "")}.` : "The chat bubble is off that site.");
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };

  if (desk && online) {
    const days = Math.max(0, Math.ceil((desk.expiresAt - Date.now() / 1000) / 86400));
    const origin = new URL(desk.url).origin;
    return (
      <section className="sx-desk">
        <h4>Help desk and chat bubble</h4>
        <p className="small">
          <span className="live-dot" aria-hidden="true" /> <b>Online</b> at{" "}
          <a href={desk.url} target="_blank" rel="noopener">
            {desk.url.replace(/^https?:\/\//, "")}
          </a>{" "}
          · {days} days left
        </p>
        {stats && (
          <div className="sx-stats">
            <span>
              <b>{stats.questions}</b> questions this week
            </span>
            <span>
              <b>{stats.questions ? Math.round((stats.answered / stats.questions) * 100) : 0}%</b> answered from the help center
            </span>
            <span>
              <b>{stats.rated ? `${stats.stars}★` : "–"}</b> {stats.rated ? `from ${stats.rated} rating${stats.rated === 1 ? "" : "s"}` : "no ratings yet"}
            </span>
          </div>
        )}
        <NameField r={r} kit={kit} />
        <p className="muted small">Put the bubble on any website: paste this before &lt;/body&gt;. It answers from the help center, in each customer's own language, and asks "Was this helpful?".</p>
        <pre className="sx-code">{helpEmbed(origin, desk.slug)}</pre>
        <div className="result-actions">
          <button type="button" className="btn small" onClick={() => void copy(helpEmbed(origin, desk.slug), "Snippet copied.")}>
            Copy the snippet
          </button>
          <button type="button" className="btn small" onClick={() => void copy(desk.url, "Link copied.")}>
            Copy link
          </button>
          {changed && (
            <button type="button" className="btn small primary" disabled={busy} onClick={() => void update()}>
              Update the help desk
            </button>
          )}
          <button type="button" className="btn small danger" disabled={busy} onClick={() => void remove()}>
            Take it offline
          </button>
        </div>
        {sites.length > 0 && (
          <>
            <p className="muted small" style={{ marginTop: 10 }}>
              Sites you published from the office:
            </p>
            <ul className="sx-sites">
              {sites.map((s) => {
                const on = !!desk.sites?.includes(s.page.slug);
                return (
                  <li key={s.id}>
                    <span>{s.title.replace(/^[^:]+:\s*/, "")}</span>
                    <button type="button" className={`btn small ${on ? "" : "primary"}`} disabled={busy} onClick={() => approval.gate(r, on ? "take the bubble off the site" : "put the bubble on the site", () => void toggleSite(s, !on))}>
                      {on ? "Take the bubble off" : "Add the bubble"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    );
  }
  return (
    <section className="sx-desk">
      <h4>Help desk and chat bubble</h4>
      <p className="muted small">
        The help center online at agentfloor.works/h/…, with a chat bubble for your website (and the sites you publish here) that answers from it in each customer's own language, names the article and asks "Was this helpful?". Fill in the [placeholders] first. A safety check reads it; it stays up for {HELP_LIMITS.days} days after each update.
      </p>
      <NameField r={r} kit={kit} />
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={busy || !kit.articles.length || deskName(kit).length < 2} onClick={() => approval.gate(r, "put the help center online", () => void publish())}>
          {busy ? "Checking…" : "Put it online with a chat bubble"}
        </button>
      </div>
    </section>
  );
}

/** The business's name as the help desk and its bubble show it. */
function NameField({ r, kit }: { r: Result; kit: SupportKit }) {
  return (
    <label className="sx-namerow small">
      Business name
      <input className="sx-name" value={kit.deskName ?? guessBusiness(kit.business)} maxLength={60} onChange={(e) => saveKit(r, { deskName: e.target.value })} />
    </label>
  );
}

// ---- inbox import ---------------------------------------------------------------------------------

export function InboxImport({ r, ex }: { r: Result; ex: Support }) {
  const [text, setText] = useState("");
  const running = useStore((s) => s.running);
  const ended = !ex.token || (ex.tokenExp ?? 0) < Date.now();
  const go = (t: string, csv: boolean) => {
    const msgs = importMessages(t, csv);
    if (!msgs.length) return actions.toast("No customer messages found. Paste one message per paragraph, or use a CSV with a message column.");
    void services.docs?.supportImport(r.id, msgs).then(() => setText(""));
  };
  const file = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2_000_000) return actions.toast("That file is too big. Keep it under 2 MB.");
    go(await f.text(), /\.csv$/i.test(f.name) || f.type === "text/csv");
  };
  return (
    <section className="sx-import">
      <h4>
        Inbox import <span className="muted small">· Ruby sorts them, urgent first</span>
      </h4>
      <p className="muted small">
        Paste customer messages (one per paragraph) or drop a CSV export from your inbox. Ruby drafts a reply to each in the language the customer wrote in. Emails and phone numbers are removed before she reads them. Up to {HELP_LIMITS.importRows} at a time.
      </p>
      <textarea className="sx-paste" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Hi, my order hasn't arrived yet…\n\nHola, ¿puedo cambiar el color de mi taza?"} disabled={ended} />
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={ended || running || text.trim().length < 8} onClick={() => go(text, false)}>
          Sort them
        </button>
        <label className={`btn small ${ended || running ? "disabled" : ""}`}>
          Upload a CSV
          <input type="file" accept=".csv,.txt,text/csv,text/plain" hidden disabled={ended || running} onChange={(e) => void file(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
        </label>
      </div>
      {!ended && running && <p className="muted small">Ruby can sort them as soon as the team is free.</p>}
      {ended && <p className="muted small">This Support Desk session has ended. Ask the desk for a new kit with the messages in the request.</p>}
    </section>
  );
}

// ---- Otto: articles for what customers keep asking ----------------------------------------------------

export function ArticlesBox({ r, ex }: { r: Result; ex: Support }) {
  const kit = ex.kit;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const drafts = kit.drafts ?? [];
  const ask = async () => {
    if (!kit.desk) return;
    setBusy(true);
    setNote("");
    try {
      const res = await api.helpGaps(kit.desk.slug, kit.desk.token, kit.tickets.map((t) => `${t.topic}: ${t.summary}`).slice(0, 40));
      if (res.note) setNote(res.note);
      else if (!res.articles.length) setNote("Otto read the questions: the help center already covers them.");
      saveKit(r, { drafts: res.articles });
      if (res.articles.length) actions.log(`Otto wrote ${res.articles.length} new help article${res.articles.length === 1 ? "" : "s"} from what customers keep asking.`, "otto");
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };
  const add = (a: HelpArticle) => {
    const { title, category, body } = a;
    saveKit(r, { articles: [...kit.articles, { title, category, body }].slice(0, HELP_LIMITS.articles), drafts: drafts.filter((d) => d.title !== a.title) });
    actions.toast(kit.desk ? "Added. Update the help desk to put it online." : "Added to the help center.");
  };
  return (
    <section className="sx-articles">
      <h4>
        New help articles <span className="muted small">· Otto</span>
      </h4>
      <p className="muted small">Otto reads what customers asked the bubble that it couldn't answer (or answered badly), and your inbox, and writes articles for the questions that keep coming back.</p>
      {drafts.length > 0 && (
        <ul className="sx-drafts">
          {drafts.map((a) => (
            <li key={a.title}>
              <details>
                <summary>
                  <b>{a.title}</b> <span className="muted small">· {a.category}{a.asked ? ` · asked ${a.asked}×` : ""}</span>
                </summary>
                <p className="small">{a.body}</p>
              </details>
              <div className="result-actions">
                <button type="button" className="btn small primary" onClick={() => approval.gate(r, "add the article", () => add(a))}>
                  Add to the help center
                </button>
                <button type="button" className="btn small" onClick={() => saveKit(r, { drafts: drafts.filter((d) => d.title !== a.title) })}>
                  Skip
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {note && <p className="muted small">{note}</p>}
      <div className="result-actions">
        <button type="button" className="btn small" disabled={busy || !kit.desk} onClick={() => void ask()} title={kit.desk ? "" : "Put the help center online first"}>
          {busy ? "Otto is reading…" : "Ask Otto for new articles"}
        </button>
        {!kit.desk && <span className="muted small">Put the help center online first.</span>}
      </div>
    </section>
  );
}

// ---- Jade: the weekly report ----------------------------------------------------------------------

export function ReportBox({ r, ex }: { r: Result; ex: Support }) {
  const kit = ex.kit;
  const [busy, setBusy] = useState(false);
  const rep = kit.report;
  const ask = async () => {
    if (!kit.desk) return;
    setBusy(true);
    try {
      const res = await api.helpReport(kit.desk.slug, kit.desk.token);
      saveKit(r, { report: res });
      actions.log("Jade wrote the weekly report of the chat bubble.", "jade");
    } catch (err) {
      actions.toast(errText(err));
    } finally {
      setBusy(false);
    }
  };
  const slug = kit.business.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "support";
  return (
    <section className="sx-report">
      <h4>
        Weekly report <span className="muted small">· Jade</span>
      </h4>
      {rep ? (
        <>
          <div className="sx-stats">
            <span>
              <b>{rep.stats.questions}</b> questions
            </span>
            <span>
              <b>{rep.stats.answered}</b> answered
            </span>
            <span>
              <b>{rep.stats.rated ? `${Math.round((rep.stats.helpful / rep.stats.rated) * 100)}%` : "–"}</b> found it helpful
            </span>
          </div>
          <div className="markdown small" dangerouslySetInnerHTML={{ __html: renderMarkdown(rep.markdown) }} />
          <p className="muted small">Written {new Date(rep.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} from the last 7 days.</p>
        </>
      ) : (
        <p className="muted small">The week of the chat bubble: how many questions, how many it answered, the stars customers gave, the languages they wrote in, and what to add to the help center.</p>
      )}
      <div className="result-actions">
        <button type="button" className="btn small" disabled={busy || !kit.desk} onClick={() => void ask()} title={kit.desk ? "" : "Put the help center online first"}>
          {busy ? "Jade is writing…" : rep ? "Write this week's report again" : "Ask Jade for the weekly report"}
        </button>
        {rep && (
          <button type="button" className="btn small" onClick={() => approval.gate(r, "download the report", () => downloadBlob(new Blob([rep.markdown], { type: "text/markdown" }), `${slug}-weekly-report.md`))}>
            Download (.md)
          </button>
        )}
      </div>
    </section>
  );
}
