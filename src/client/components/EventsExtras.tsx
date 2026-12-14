// Events Desk's kit: the plan (agenda, run of show, the checklist up to the day), the event page (checked and edited
// here, then published with a real RSVP form), the guest list with check-in at the door, the invite and the reminder
// with a calendar file, name badges to print, the budget worked out in code, the follow-up (the thank-you and what
// people answered on the feedback form), and the kit as a ZIP. The event's key, kept in this browser, reads the
// guest list, checks people in, edits and deletes. Level 2 (EventsLive, EventDoor): tickets scanned at the door, the
// venue's live screen and the room's questions, a monthly series with its regulars, and the recap.
import { useCallback, useEffect, useMemo, useState } from "react";
import { budgetTotals, csv, eventIcs, EVENTS_LIMITS, money, rsvpCsv, whenText, type EventKit, type EventOwnerRes, type EventPage } from "../../shared/events";
import { api, ApiFailure } from "../api";
import { savedEvents, useSavedEvents } from "../events/saved";
import { renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { DoorScanner } from "./EventDoor";
import { GuestInvites } from "./Floor5Pass";
import { SendBudget } from "./Floors45Pass";
import { LiveTab, qnaCsv, RecapTab, SeriesTab } from "./EventsLive";
import { eventRecap, recapMarkdown } from "../../shared/eventslive";

type Events = Extract<ResultExtra, { kind: "events" }>;
const TABS = ["Plan", "Event page", "Guests", "Live", "Series", "Recap", "Invites", "Badges", "Budget", "Follow-up", "Kit"] as const;
type Tab = (typeof TABS)[number];

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "event";
const Md = ({ text }: { text: string }) => <article className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />;

/** The page as the kit first drafts it, from the plan and Juno's words. */
function draftPage(kit: EventKit): EventPage {
  const p = kit.plan, c = kit.comms;
  return {
    name: p.name,
    tagline: c?.page.headline || p.tagline,
    host: "",
    date: p.date,
    start: p.start,
    end: p.end,
    where: p.where,
    capacity: p.capacity,
    about: c?.page.about || p.goal,
    details: c?.page.details ?? [],
    agenda: p.agenda.slice(0, EVENTS_LIMITS.agenda),
    faq: c?.page.faq ?? [],
    feedback: c?.feedback ?? [],
    tz: (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      } catch {
        return "";
      }
    })(),
    wifi: "",
  };
}

export function EventsExtras({ r, ex }: { r: Result; ex: Events }) {
  const [tab, setTab] = useState<Tab>("Plan");
  const kit = ex.kit;
  const id = kit.published?.id;
  const key = useSavedEvents((s) => (id ? s.list.find((x) => x.id === id)?.key : undefined));
  const [owner, setOwner] = useState<EventOwnerRes | null>(null);
  const refresh = useCallback(async () => {
    if (!id || !key) return;
    try {
      setOwner(await api.eventOwner({ id, key }));
    } catch (err) {
      if (err instanceof ApiFailure) actions.toast(err.message);
    }
  }, [id, key]);
  useEffect(() => {
    if (tab === "Guests" || tab === "Live" || tab === "Recap" || tab === "Badges" || tab === "Follow-up" || tab === "Kit") void refresh();
  }, [tab, refresh]);
  return (
    <div className="doc-extras finance-extras events-extras">
      <div className="fin-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
            {t === "Guests" && owner && <i className="lgl-count">{owner.rsvps.filter((x) => x.status === "going").length}</i>}
          </button>
        ))}
      </div>
      {tab === "Plan" && <PlanTab kit={kit} />}
      {tab === "Event page" && <PageTab r={r} ex={ex} showKey={key} />}
      {tab === "Guests" && <GuestsTab ex={ex} showKey={key} owner={owner} setOwner={setOwner} refresh={refresh} />}
      {tab === "Live" && <LiveTab ex={ex} showKey={key} owner={owner} setOwner={setOwner} refresh={refresh} draft={draftPage} />}
      {tab === "Series" && <SeriesTab r={r} ex={ex} showKey={key} draft={draftPage} />}
      {tab === "Recap" && <RecapTab ex={ex} owner={owner} draft={draftPage} />}
      {tab === "Invites" && <InvitesTab r={r} kit={kit} />}
      {tab === "Badges" && <BadgesTab kit={kit} owner={owner} />}
      {tab === "Budget" && <BudgetTab kit={kit} owner={owner} />}
      {tab === "Follow-up" && <FollowTab kit={kit} owner={owner} />}
      {tab === "Kit" && <KitTab ex={ex} owner={owner} showKey={key} />}
    </div>
  );
}

function PlanTab({ kit }: { kit: EventKit }) {
  const p = kit.plan;
  const md = [
    `**${whenText(p)}**${p.where ? ` · ${p.where}` : ""}${p.capacity ? ` · ${p.capacity} places` : ""}`,
    p.goal ? `**What a guest should leave with:** ${p.goal}` : "",
    p.agenda.length ? `### Agenda (what guests see)\n\n| Time | What | Who |\n|---|---|---|\n${p.agenda.map((a) => `| ${a.time} | ${a.title} | ${a.who} |`).join("\n")}` : "",
    p.run.length ? `### Run of show (for the team)\n\n| Time | What | Who | If it goes wrong |\n|---|---|---|---|\n${p.run.map((x) => `| ${x.time} | ${x.what} | ${x.who} | ${x.note} |`).join("\n")}` : "",
    p.checklist.length ? `### Up to the day\n\n${p.checklist.map((x) => `- [ ] **${x.when}:** ${x.what}${x.who ? ` (${x.who})` : ""}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
  return <Md text={md} />;
}

function PageTab({ r, ex, showKey }: { r: Result; ex: Events; showKey?: string }) {
  const kit = ex.kit, pub = kit.published;
  const [e, setE] = useState<EventPage>(() => ({ ...draftPage(kit), ...(pub?.page ?? {}) }));
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof EventPage>(k: K, v: EventPage[K]) => setE((x) => ({ ...x, [k]: v }));
  const save = async () => {
    if (e.name.trim().length < 2) return actions.toast("Give the event a name.");
    setBusy(true);
    try {
      if (pub && showKey) {
        await api.eventUpdate({ id: pub.id, key: showKey, event: e });
        actions.updateExtra(r.id, { ...ex, kit: { ...kit, published: { ...pub, page: e } } });
        actions.toast("The event page is updated.");
      } else {
        const res = await api.eventPublish({ visitorId: useStore.getState().visitorId, event: e });
        actions.setQuota(res.quota);
        savedEvents.save({ id: res.id, key: res.key, name: e.name });
        actions.updateExtra(r.id, { ...ex, kit: { ...kit, published: { id: res.id, url: res.url, page: e } } });
        actions.toast("The event page is up, with its RSVP form.");
      }
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ev-form">
      {pub ? (
        <div className="pod-feed">
          <b>Event page</b>
          <code>{pub.url}</code>
          <button type="button" className="btn small" onClick={() => copy(pub.url, "Link copied.")}>Copy</button>
          <a className="btn small" href={pub.url} target="_blank" rel="noopener">Open</a>
        </div>
      ) : (
        <p className="small">Check the details, then publish: guests RSVP on the page, and you see the list here. It uses one of today's publishes, and it's taken down 30 days after the event.</p>
      )}
      <div className="ev-grid">
        <label>Name<input value={e.name} maxLength={EVENTS_LIMITS.nameChars} onChange={(x) => set("name", x.target.value)} /></label>
        <label>Hosted by<input value={e.host} maxLength={EVENTS_LIMITS.nameChars} placeholder="You, your company or your group" onChange={(x) => set("host", x.target.value)} /></label>
        <label>Date<input type="date" value={e.date} onChange={(x) => set("date", x.target.value)} /></label>
        <label>Starts<input type="time" value={e.start} onChange={(x) => set("start", x.target.value)} /></label>
        <label>Ends<input type="time" value={e.end} onChange={(x) => set("end", x.target.value)} /></label>
        <label>Places<input type="number" min={1} max={EVENTS_LIMITS.rsvps} value={e.capacity ?? ""} placeholder="No limit" onChange={(x) => set("capacity", x.target.value ? Math.max(1, Math.min(EVENTS_LIMITS.rsvps, Math.floor(Number(x.target.value)))) : null)} /></label>
        <label className="wide">Where<input value={e.where} maxLength={200} placeholder="The venue and address, or the link for an online event" onChange={(x) => set("where", x.target.value)} /></label>
        <label className="wide">One line<input value={e.tagline} maxLength={160} onChange={(x) => set("tagline", x.target.value)} /></label>
        <label className="wide">About<textarea rows={5} value={e.about} maxLength={1500} onChange={(x) => set("about", x.target.value)} /></label>
        <label>Wi-Fi (on the live screen)<input value={e.wifi} maxLength={80} placeholder="Network · password" onChange={(x) => set("wifi", x.target.value)} /></label>
        <label>Time zone<input value={e.tz} maxLength={64} placeholder="America/Chicago" onChange={(x) => set("tz", x.target.value.trim())} /></label>
        <label className="wide">Good to know (one per line)<textarea rows={3} value={e.details.join("\n")} onChange={(x) => set("details", x.target.value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 8))} /></label>
      </div>
      <p className="muted small">The agenda ({e.agenda.length} items), {e.faq.length} questions and the feedback form ({e.feedback.length} questions) come from the plan. Times are the venue's local time. The live screen is public like the page, so only put a guest Wi-Fi there.</p>
      <button type="button" className="btn" disabled={busy} onClick={save}>{busy ? "Saving…" : pub ? (showKey ? "Save changes to the page" : "Published from another browser") : "Publish the event page"}</button>
    </div>
  );
}

function GuestsTab({ ex, showKey, owner, setOwner, refresh }: { ex: Events; showKey?: string; owner: EventOwnerRes | null; setOwner: (o: EventOwnerRes) => void; refresh: () => Promise<void> }) {
  const pub = ex.kit.published;
  const [q, setQ] = useState("");
  const [door, setDoor] = useState(false);
  if (!pub) return <p className="small">Publish the event page first: RSVPs come in on it and show up here.</p>;
  if (!showKey) return <p className="muted small">This event page was published from another browser: its guest list is there.</p>;
  if (!owner) return <p className="muted small">Loading the guest list…</p>;
  const going = owner.rsvps.filter((x) => x.status === "going"), wait = owner.rsvps.filter((x) => x.status === "waitlist");
  const inside = going.filter((x) => x.checkedIn).length;
  const shown = owner.rsvps.filter((x) => !q || `${x.name} ${x.email}`.toLowerCase().includes(q.toLowerCase()));
  const toggle = async (rid: number, on: boolean) => {
    setOwner({ ...owner, rsvps: owner.rsvps.map((x) => (x.id === rid ? { ...x, checkedIn: on ? Math.floor(Date.now() / 1000) : 0 } : x)) });
    try {
      await api.eventCheckin({ id: pub.id, key: showKey, rsvp: rid, in: on });
    } catch {
      actions.toast("That didn't save. Check the connection and try again.");
      void refresh();
    }
  };
  const doorLink = showKey ? `${location.origin}/door#${pub.id}.${showKey}.${encodeURIComponent(ex.kit.plan.name.slice(0, 60))}` : "";
  return (
    <div className="ev-guests">
      {door && showKey && (
        <div className="door-overlay" role="dialog" aria-label="Scan tickets at the door">
          <DoorScanner id={pub.id} eventKey={showKey} name={ex.kit.plan.name} onClose={() => { setDoor(false); void refresh(); }} />
        </div>
      )}
      <div className="ev-doorbar">
        <button type="button" className="btn" onClick={() => setDoor(true)}>Scan tickets at the door</button>
        <button type="button" className="btn ghost" onClick={() => copy(doorLink, "Door link copied. Send it only to whoever is on the door.")}>Door link for another phone</button>
      </div>
      <p className="muted small">Every RSVP gets a ticket with a QR code. The door link opens the scanner on any phone; whoever has it can check guests in and see the list, so keep it to your door team.</p>
      <p className="small">
        <b>{going.length}</b> going{wait.length ? <> · <b>{wait.length}</b> on the waitlist</> : null} · <b>{inside}</b> checked in · {owner.views} page views{" "}
        <button type="button" className="btn small" onClick={() => void refresh()}>Refresh</button>{" "}
        {owner.rsvps.length > 0 && <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([rsvpCsv(owner.rsvps)], { type: "text/csv" }), `${slug(ex.kit.plan.name)}-guests.csv`)}>Download CSV</button>}
      </p>
      {owner.rsvps.length === 0 ? (
        <p className="muted small">No RSVPs yet. Share the event page.</p>
      ) : (
        <>
          <input className="ev-search" placeholder="Find a guest at the door" value={q} onChange={(e) => setQ(e.target.value)} />
          <table className="ev-table">
            <thead><tr><th>In</th><th>Name</th><th>Email</th><th>Note</th><th /></tr></thead>
            <tbody>
              {shown.map((x) => (
                <tr key={x.id} className={x.checkedIn ? "in" : ""}>
                  <td><input type="checkbox" aria-label={`Check in ${x.name}`} checked={!!x.checkedIn} disabled={x.status !== "going"} onChange={(e) => void toggle(x.id, e.target.checked)} /></td>
                  <td>{x.name}</td>
                  <td className="muted">{x.email}</td>
                  <td className="muted">{x.note}</td>
                  <td>{x.status === "waitlist" ? <span className="ev-wait">waitlist</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="muted small">Guests said yes to share their name, email and note with you, for this event only. They're deleted with the page, 30 days after the event.</p>
    </div>
  );
}

const fill = (s: string, url?: string, feedback?: string) => s.replace(/\[link to the event page\]/gi, url ?? "[link to the event page]").replace(/\[feedback link\]/gi, feedback ?? "[feedback link]");

function InvitesTab({ r, kit }: { r: Result; kit: EventKit }) {
  const c = kit.comms, url = kit.published?.url;
  if (!c) return <p className="small">The invites didn't come through in this kit. Ask Events Desk again for them.</p>;
  const ics = () => downloadBlob(new Blob([eventIcs({ id: kit.published?.id ?? slug(kit.plan.name), name: kit.plan.name, date: kit.plan.date, start: kit.plan.start, end: kit.plan.end, where: kit.plan.where, url: url ?? location.origin })], { type: "text/calendar" }), `${slug(kit.plan.name)}.ics`);
  return (
    <div>
      {!url && <p className="small muted">Publish the event page and its link fills in below.</p>}
      {[["The invite", c.invite], ["The reminder (the day before)", c.reminder]].map(([title, m]) => {
        const mail = m as { subject: string; body: string };
        const text = `Subject: ${mail.subject}\n\n${fill(mail.body, url)}`;
        return (
          <div key={title as string} className="ev-mail">
            <h5>{title as string}</h5>
            <pre>{text}</pre>
            <button type="button" className="btn small" onClick={() => copy(text, "Copied.")}>Copy</button>
          </div>
        );
      })}
      <p className="small">
        {kit.plan.date ? <button type="button" className="btn small" onClick={ics}>Download the calendar file (.ics)</button> : <span className="muted">Set a date on the event page for a calendar file.</span>}
      </p>
      <GuestInvites r={r} kit={kit} />
    </div>
  );
}

/** Name badges, eight to an A4 page, ready to print (or blank ones to fill in by hand). */
function printBadges(event: string, names: string[]) {
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) return actions.toast("Allow pop-ups to print the badges.");
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const list = names.length ? names : Array.from({ length: 8 }, () => "");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Name badges</title><style>@page{size:A4;margin:10mm}body{margin:0;font-family:Inter,system-ui,sans-serif}.g{display:grid;grid-template-columns:1fr 1fr;gap:6mm}.b{height:62mm;border:1px dashed #A78BFA;border-radius:4mm;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:4mm;box-sizing:border-box;break-inside:avoid}.k{font:700 9pt sans-serif;letter-spacing:2pt;color:#7C3AED;text-transform:uppercase}.n{font:800 24pt/1.1 sans-serif;margin-top:4mm;text-align:center;min-height:12mm;border-bottom:${names.length ? "0" : "1px solid #CBD5E1"};width:85%}.h{margin-top:4mm;font:600 9pt sans-serif;color:#64748B}</style></head><body><div class="g">${list.map((n) => `<div class="b"><div class="k">${esc(event)}</div><div class="n">${esc(n)}</div><div class="h">Hello, my name is</div></div>`).join("")}</div></body></html>`);
  w.document.close();
  w.focus();
  window.setTimeout(() => w.print(), 300);
}

function BadgesTab({ kit, owner }: { kit: EventKit; owner: EventOwnerRes | null }) {
  const names = (owner?.rsvps ?? []).filter((x) => x.status === "going").map((x) => x.name);
  return (
    <div>
      <p className="small">Name badges, eight to an A4 page, with the event's name. {names.length ? `${names.length} guests from the RSVPs.` : "No RSVPs yet: print blank ones to fill in by hand."}</p>
      <button type="button" className="btn" onClick={() => printBadges(kit.plan.name, names)}>{names.length ? `Print ${names.length} badges` : "Print blank badges"}</button>{" "}
      {names.length > 0 && <button type="button" className="btn ghost" onClick={() => printBadges(kit.plan.name, [])}>Blank ones too</button>}
    </div>
  );
}

function BudgetTab({ kit, owner }: { kit: EventKit; owner: EventOwnerRes | null }) {
  const c = kit.comms;
  const going = owner?.rsvps.filter((x) => x.status === "going").length ?? 0;
  const [guests, setGuests] = useState<number>(kit.plan.capacity ?? (going || 30));
  if (!c?.budget.length) return <p className="small">The budget didn't come through in this kit.</p>;
  const b = budgetTotals(c.budget, guests);
  return (
    <div>
      <table className="ev-table">
        <thead><tr><th>Item</th><th>Qty</th><th>Each</th><th>Line</th><th>Note</th></tr></thead>
        <tbody>{b.rows.map((x, i) => <tr key={i}><td>{x.item}</td><td>{x.qty}</td><td>{money(x.each, c.currency)}</td><td><b>{money(x.line, c.currency)}</b></td><td className="muted">{x.note}</td></tr>)}</tbody>
      </table>
      <p className="small">
        <b>Total: {money(b.total, c.currency)}</b> · for{" "}
        <input className="ev-num" type="number" min={1} value={guests} onChange={(e) => setGuests(Math.max(1, Math.floor(Number(e.target.value) || 1)))} /> guests: <b>{b.perGuest != null ? money(b.perGuest, c.currency) : "–"}</b> each
        {going > 0 && <span className="muted"> ({going} going so far)</span>}
      </p>
      <p className="muted small">Nico's prices are typical estimates, not quotes: ask suppliers for real ones. The totals are worked out in code.</p>
      <SendBudget event={kit.plan.name} date={kit.plan.date} rows={b.rows} total={b.total} currency={c.currency} />
      {c.suppliers.length > 0 && <Md text={`### Who to book\n\n${c.suppliers.map((s) => `- **${s.what}:** ${s.ask.join("; ")}`).join("\n")}`} />}
    </div>
  );
}

function FollowTab({ kit, owner }: { kit: EventKit; owner: EventOwnerRes | null }) {
  const c = kit.comms, pub = kit.published;
  const fb = pub ? `${pub.url}/feedback` : undefined;
  const text = c ? `Subject: ${c.thanks.subject}\n\n${fill(c.thanks.body, pub?.url, fb)}` : "";
  const stats = useMemo(() => {
    if (!owner) return [];
    return owner.questions.map((q, i) => {
      const vals = owner.feedback.map((f) => f.answers[i]).filter((v) => v !== "" && v != null);
      if (q.kind === "rating") {
        const nums = vals.map(Number).filter((n) => n >= 1 && n <= 5);
        return { q: q.q, kind: q.kind, n: nums.length, avg: nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null, texts: [] as string[] };
      }
      return { q: q.q, kind: q.kind, n: vals.length, avg: null, texts: vals.map(String).slice(-20) };
    });
  }, [owner]);
  return (
    <div>
      {c && (
        <div className="ev-mail">
          <h5>The thank-you (the day after)</h5>
          <pre>{text}</pre>
          <button type="button" className="btn small" onClick={() => copy(text, "Copied.")}>Copy</button>
        </div>
      )}
      {fb ? (
        <div className="pod-feed"><b>Feedback form</b><code>{fb}</code><button type="button" className="btn small" onClick={() => copy(fb, "Link copied.")}>Copy</button></div>
      ) : (
        <p className="muted small">Publish the event page and it gets a feedback form, linked from the thank-you.</p>
      )}
      {owner && (
        <>
          <h5>What people said ({owner.feedback.length})</h5>
          {owner.feedback.length === 0 ? <p className="muted small">No answers yet.</p> : stats.map((s, i) => (
            <div key={i} className="ev-stat">
              <b>{s.q}</b> {s.kind === "rating" ? <span>{s.avg != null ? `${s.avg} / 5` : "–"} <span className="muted">({s.n})</span></span> : <span className="muted">({s.n})</span>}
              {s.texts.length > 0 && <ul>{s.texts.map((t, j) => <li key={j}>{t}</li>)}</ul>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function KitTab({ ex, owner, showKey }: { ex: Events; owner: EventOwnerRes | null; showKey?: string }) {
  const kit = ex.kit, p = kit.plan, c = kit.comms, pub = kit.published;
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const zip = async () => {
    setBusy(true);
    try {
      const { default: PizZip } = await import("pizzip");
      const z = new PizZip();
      const name = slug(p.name);
      const { eventMarkdown } = await import("../../shared/events");
      z.file("plan.md", eventMarkdown(kit));
      z.file("run-of-show.csv", csv([["time", "what", "who", "if it goes wrong"], ...p.run.map((x) => [x.time, x.what, x.who, x.note])]));
      z.file("checklist.csv", csv([["when", "what", "who", "done"], ...p.checklist.map((x) => [x.when, x.what, x.who, ""])]));
      if (c) {
        const b = budgetTotals(c.budget, p.capacity);
        z.file("budget.csv", csv([["item", "qty", `each (${c.currency})`, `line (${c.currency})`, "note"], ...b.rows.map((x) => [x.item, x.qty, x.each, x.line, x.note]), ["total", "", "", b.total, ""]]));
        z.file("invite.txt", `Subject: ${c.invite.subject}\n\n${fill(c.invite.body, pub?.url)}\n`);
        z.file("reminder.txt", `Subject: ${c.reminder.subject}\n\n${fill(c.reminder.body, pub?.url)}\n`);
        z.file("thank-you.txt", `Subject: ${c.thanks.subject}\n\n${fill(c.thanks.body, pub?.url, pub ? `${pub.url}/feedback` : undefined)}\n`);
      }
      if (p.date) z.file(`${name}.ics`, eventIcs({ id: pub?.id ?? name, name: p.name, date: p.date, start: p.start, end: p.end, where: p.where, url: pub?.url ?? location.origin }));
      if (owner?.rsvps.length) z.file("guests.csv", rsvpCsv(owner.rsvps));
      if (owner?.feedback.length) z.file("feedback.csv", csv([owner.questions.map((q) => q.q), ...owner.feedback.map((f) => f.answers)]));
      if (owner?.qna?.length) z.file("questions.csv", qnaCsv(owner.qna));
      if (owner && pub) z.file("recap.md", recapMarkdown(p.name, whenText(pub.page ?? p), eventRecap(owner, owner.tz || pub.page?.tz)));
      z.file("README.txt", `${p.name}: an event kit from Events Desk at AgentFloor (Sloane, Remy, Juno, Ivy, Nico and Esme). AI-generated: check every detail before you send it.\n\n${pub ? `Event page with RSVPs: ${pub.url}\nLive screen for the venue: ${pub.url}/live\nQuestions from the room: ${pub.url}/ask\nFeedback form: ${pub.url}/feedback\n` : "The event page isn't published yet.\n"}When: ${whenText(p)}${p.where ? `\nWhere: ${p.where}` : ""}\n\nplan.md: the plan, the agenda, the run of show, the budget and the emails\nrun-of-show.csv, checklist.csv, budget.csv: for a spreadsheet\ninvite.txt, reminder.txt, thank-you.txt: to send\n${p.date ? `${name}.ics: the calendar file\n` : ""}${owner?.rsvps.length ? "guests.csv: who said yes (shared with you for this event only)\n" : ""}${owner?.feedback.length ? "feedback.csv: what people answered\n" : ""}${owner?.qna?.length ? "questions.csv: what the room asked, with the votes\n" : ""}${owner && pub ? "recap.md: the recap, worked out in code from the real guest list, check-ins, feedback and questions\n" : ""}`);
      downloadBlob(z.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${name}-event-kit.zip`);
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!pub || !showKey) return;
    if (!window.confirm("Take the event page down? Its RSVPs and feedback are deleted for good.")) return;
    try {
      await api.eventDelete({ id: pub.id, key: showKey });
      savedEvents.remove(pub.id);
      setGone(true);
      actions.toast("The event page is taken down.");
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Please try again.");
    }
  };
  return (
    <div>
      <p className="small">The event kit: the plan, the run of show, the checklist and the budget (as spreadsheets), the invite, the reminder and the thank-you, the calendar file{owner?.rsvps.length ? ", the guest list" : ""}{owner?.feedback.length ? " and the feedback" : ""}.</p>
      <button type="button" className="btn" disabled={busy} onClick={zip}>{busy ? "Packing…" : "Download the event kit (ZIP)"}</button>
      {pub && showKey && <p className="small pod-danger">{gone ? <span className="muted">The event page is taken down.</span> : <button type="button" className="btn small ghost" onClick={del}>Take the event page down</button>}</p>}
    </div>
  );
}
