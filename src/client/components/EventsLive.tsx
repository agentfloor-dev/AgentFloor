// Events Desk level 2 in the kit: the night itself (the venue's live screen, the room's questions to pin, answer or
// hide), the series (the next event a month on, the regulars who keep coming) and the recap (worked out in code from
// the real guest list, check-ins, feedback and questions, as a PDF, and passed on to Podcast Studio or Data Desk).
import { useEffect, useMemo, useState } from "react";
import { csv, whenText, type EventKit, type EventOwnerRes, type EventPage } from "../../shared/events";
import { attendanceCsvRows, eventRecap, inText, monthlyRule, nextMonthly, nowNext, onScreen, qrSvg, recapMarkdown, regulars, venueNow, type Question, type QuestionState, type SeriesOwnerRes } from "../../shared/eventslive";
import { api, ApiFailure } from "../api";
import { readAttachment } from "../docs/attach";
import { savedEvents } from "../events/saved";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { SendSeries } from "./Floor5Pass";

type Events = Extract<ResultExtra, { kind: "events" }>;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "event";
async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}
const Link = ({ label, url }: { label: string; url: string }) => (
  <div className="pod-feed">
    <b>{label}</b>
    <code>{url}</code>
    <button type="button" className="btn small" onClick={() => copy(url, "Link copied.")}>Copy</button>
    <a className="btn small" href={url} target="_blank" rel="noopener">Open</a>
  </div>
);
/** The page as it went up (or as the kit drafts it, for kits published before level 2 kept it). */
export const pageOf = (kit: EventKit, draft: (k: EventKit) => EventPage): EventPage => kit.published?.page ?? draft(kit);

// ---- the night: the live screen and the room's questions ------------------------------------------------------

export function LiveTab({ ex, showKey, owner, setOwner, refresh, draft }: { ex: Events; showKey?: string; owner: EventOwnerRes | null; setOwner: (o: EventOwnerRes) => void; refresh: () => Promise<void>; draft: (k: EventKit) => EventPage }) {
  const pub = ex.kit.published;
  const [tick, setTick] = useState(0);
  const [pv, setPv] = useState("19:15");
  useEffect(() => {
    const t = window.setInterval(() => setTick((x) => x + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  if (!pub) return <p className="small">Publish the event page first. Then it gets a live screen for the venue and a page where guests ask questions.</p>;
  const e = pageOf(ex.kit, draft);
  const tz = owner?.tz || e.tz || "";
  void tick;
  const nn = nowNext(e, venueNow(tz));
  const qs = owner?.qna ?? [];
  const screenQ = onScreen(qs);
  const live = `${pub.url}/live`, ask = `${pub.url}/ask`;
  const set = async (q: Question, state: QuestionState) => {
    if (!showKey || !owner) return;
    try {
      const r = await api.eventQuestion({ id: pub.id, key: showKey, q: q.id, state });
      setOwner({ ...owner, qna: r.qna });
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't save. Try again.");
    }
  };
  const showing =
    nn.state === "on" && nn.now ? `Now: ${nn.now.title}${nn.next ? `, then ${nn.next.title} ${inText(nn.inMin)}` : ""}` : nn.state === "early" ? `Welcome${nn.next ? `: ${nn.next.title} starts ${inText(nn.inMin)}` : ""}` : nn.state === "before" ? `Coming up: ${whenText(e)} (${nn.days === 1 ? "tomorrow" : `in ${nn.days} days`}), with the RSVP code` : nn.state === "after" ? "That's a wrap, with the feedback code" : "The event's name (set a date for now and next)";
  return (
    <div className="ev-live">
      <Link label="Live screen" url={live} />
      <p className="small">Open it on the venue's TV or projector, full screen. It works out what's on now and next from the agenda, in {tz ? tz.replace(/_/g, " ") : "UTC (set the time zone on the event page)"}, and reloads itself every 20 seconds. {e.wifi ? <>It shows the Wi-Fi: <b>{e.wifi}</b>.</> : "Add the Wi-Fi on the event page and it shows that too."}</p>
      <div className="ev-next pv">
        <span className="small">Rehearse: the screen at</span>
        <input type="time" value={pv} onChange={(ev) => setPv(ev.target.value)} aria-label="Preview time" />
        {/^\d\d:\d\d$/.test(pv) && <a className="btn small" href={`${live}?preview=${pv}`} target="_blank" rel="noopener">Preview</a>}
      </div>
      <p className="small ev-now"><b>On the screen right now:</b> {showing}{screenQ && (nn.state === "on" || nn.state === "early") ? `, and the question “${screenQ.text}”` : ""}.</p>
      <div className="ev-ask">
        <div className="ev-qr" dangerouslySetInnerHTML={{ __html: qrSvg(ask, 132) }} />
        <div>
          <Link label="Questions" url={ask} />
          <p className="small muted">Guests ask from their phones, no name needed, and vote up what they want answered (one vote per question from each network). The screen shows the code for it.</p>
        </div>
      </div>
      <h5>
        The room's questions ({qs.filter((q) => q.state !== "hidden").length}){" "}
        <button type="button" className="btn small" onClick={() => void refresh()}>Refresh</button>
      </h5>
      {!showKey ? (
        <p className="muted small">This event was published from another browser: its questions are there.</p>
      ) : qs.length === 0 ? (
        <p className="muted small">No questions yet.</p>
      ) : (
        <table className="ev-table">
          <thead><tr><th>Votes</th><th>Question</th></tr></thead>
          <tbody>
            {[...qs].sort((a, b) => b.votes - a.votes || a.at - b.at).map((q) => (
              <tr key={q.id} className={q.state === "pinned" ? "in" : q.state === "hidden" ? "ev-hid" : ""}>
                <td><b>▲ {q.votes}</b></td>
                <td>{q.state === "pinned" && <span className="ev-wait">on screen</span>} {q.state === "answered" && <span className="ev-wait">answered</span>} {q.state === "hidden" && <span className="ev-wait">hidden</span>} {q.text}
                  <div className="ev-qbtns">
                  {q.state !== "pinned" && q.state !== "hidden" && <button type="button" className="btn small" onClick={() => void set(q, "pinned")}>On screen</button>}
                  {q.state !== "answered" && q.state !== "hidden" && <button type="button" className="btn small ghost" onClick={() => void set(q, "answered")}>Answered</button>}
                  {q.state === "hidden" || q.state === "answered" ? <button type="button" className="btn small ghost" onClick={() => void set(q, "open")}>Back</button> : <button type="button" className="btn small ghost" onClick={() => void set(q, "hidden")}>Hide</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ---- the series ----------------------------------------------------------------------------------------------

export function SeriesTab({ r, ex, showKey, draft }: { r: Result; ex: Events; showKey?: string; draft: (k: EventKit) => EventPage }) {
  const kit = ex.kit, pub = kit.published;
  const [info, setInfo] = useState<SeriesOwnerRes | null>(null);
  const e = pageOf(kit, draft);
  const [date, setDate] = useState(() => nextMonthly(e.date));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!pub || !showKey) return;
    api.eventSeries({ id: pub.id, key: showKey }).then(setInfo).catch(() => setInfo({ series: null, events: [], guests: [] }));
  }, [pub, showKey]);
  /** the guest lists as they are now (check-ins keep coming in on the night) */
  const refresh = async (): Promise<SeriesOwnerRes | null> => {
    if (!pub || !showKey) return null;
    try {
      const fresh = await api.eventSeries({ id: pub.id, key: showKey });
      setInfo(fresh);
      return fresh;
    } catch {
      return null;
    }
  };
  if (!pub) return <p className="small">Publish the event page first. Then the next one can follow a month on, as a series with its own page.</p>;
  if (!showKey) return <p className="muted small">This event was published from another browser: its series is there.</p>;
  if (!info) return <p className="muted small">Getting the series…</p>;
  const regs = regulars(info.guests);
  const next = async () => {
    if (!date) return actions.toast("Pick the date of the next one.");
    setBusy(true);
    try {
      const ev: EventPage = { ...e, date };
      const res = await api.eventPublish({ visitorId: useStore.getState().visitorId, event: ev, series: { fromId: pub.id, fromKey: showKey } });
      actions.setQuota(res.quota);
      savedEvents.save({ id: res.id, key: res.key, name: ev.name });
      const nk: EventKit = { ...kit, plan: { ...kit.plan, date }, published: { id: res.id, url: res.url, page: ev } };
      actions.addResult({ title: `Event kit: ${ev.name} (${whenText(ev)})`, markdown: r.markdown, task: r.task, mode: r.mode, extra: { kind: "events", kit: nk }, cost: { usd: 0, by: {} } });
      actions.toast("The next one is up, with its own RSVPs, in the same series.");
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ev-series">
      {info.series ? <Link label="Series page" url={info.series.url} /> : <p className="small">Run it every month: the next one goes up with the same page and its own RSVPs, and the series gets a page that lists what's coming and what's been.</p>}
      <div className="ev-next">
        <label>
          The next one
          <input type="date" value={date} onChange={(x) => setDate(x.target.value)} />
        </label>
        <span className="small muted">{e.date ? `A month on: ${monthlyRule(e.date)}.` : "This event has no date yet."}</span>
        <button type="button" className="btn" disabled={busy || !date} onClick={() => void next()}>{busy ? "Publishing…" : "Publish the next one"}</button>
      </div>
      {info.events.length > 0 && (
        <>
          <h5>In the series <button type="button" className="link-btn small" onClick={() => void refresh()}>Refresh</button></h5>
          <table className="ev-table">
            <thead><tr><th>When</th><th>Event</th><th>Going</th><th>Came</th></tr></thead>
            <tbody>{info.events.map((x) => <tr key={x.id} className={x.id === pub.id ? "in" : ""}><td>{x.date || "No date"}</td><td>{x.name}</td><td>{x.going}</td><td>{x.checkedIn}</td></tr>)}</tbody>
          </table>
          <h5>Regulars</h5>
          {regs.came.length === 0 && regs.rsvpedOften.length === 0 ? (
            <p className="muted small">Nobody has come to two of these yet. Regulars show up here once they have, from the check-ins at the door.</p>
          ) : (
            <ul className="ev-regs">
              {regs.came.map((g) => <li key={g.email}><b>{g.name}</b> came to {g.came.length} <span className="muted">· {g.email}</span></li>)}
              {regs.rsvpedOften.map((g) => <li key={g.email}>{g.name} said yes to {g.rsvped.length} <span className="muted">· {g.email}</span></li>)}
            </ul>
          )}
          <p className="muted small">Worked out in code from the guest lists of the events in this series that are still up (each goes 30 days after its day).</p>
          <SendSeries info={info} name={e.name} refresh={refresh} />
        </>
      )}
    </div>
  );
}

// ---- the recap ------------------------------------------------------------------------------------------------

export function RecapTab({ ex, owner, draft }: { ex: Events; owner: EventOwnerRes | null; draft: (k: EventKit) => EventPage }) {
  const kit = ex.kit, pub = kit.published;
  const e = pageOf(kit, draft);
  const rc = useMemo(() => (owner ? eventRecap(owner, owner.tz || e.tz) : null), [owner, e.tz]);
  const [busy, setBusy] = useState(false);
  if (!pub) return <p className="small">Publish the event page first. The recap is worked out from its real RSVPs, check-ins, feedback and questions.</p>;
  if (!owner || !rc) return <p className="muted small">Loading the numbers…</p>;
  const md = recapMarkdown(e.name, whenText(e), rc);
  const pdf = async () => {
    setBusy(true);
    try {
      const { pdfPages, imagesToPdf } = await import("../export/branded");
      downloadBlob(imagesToPdf(await pdfPages({ title: `${e.name}: the recap`, markdown: md })), `${slug(e.name)}-recap.pdf`);
    } finally {
      setBusy(false);
    }
  };
  const toPodcast = () => {
    const facts = [
      `${rc.going} said yes, ${rc.checkedIn} checked in at the door${rc.showRate != null ? ` (${rc.showRate}%)` : ""}`,
      ...rc.ratings.filter((x) => x.avg != null).map((x) => `"${x.q}": ${x.avg} out of 5 from ${x.n} answers`),
      ...rc.top.slice(0, 3).map((q) => `the room asked: "${q.text}" (${q.votes} ${q.votes === 1 ? "vote" : "votes"})`),
      ...rc.texts.flatMap((t) => t.answers.slice(0, 2).map((a) => `a guest wrote: "${a}"`)),
    ];
    useStore.setState({ outputKind: "podcast", draft: `A recap episode of "${e.name}" (${whenText(e)}). What really happened, from Events Desk's recap: ${facts.join("; ")}. Talk through what worked, what guests asked and what to change next time.`.slice(0, 1400) });
    actions.toast("The recap episode is in the task box for Podcast Studio. Send it when you're ready.");
  };
  const toData = async () => {
    try {
      const file = new File([csv(attendanceCsvRows(owner.rsvps, owner.tz || e.tz))], `${slug(e.name)}-attendance.csv`, { type: "text/csv" });
      const attachment = await readAttachment(file);
      useStore.setState({ outputKind: "datadesk", attachment, draft: `Attendance for "${e.name}" (${whenText(e)}): one row per guest, no names. When did people RSVP, how many came, when did they arrive?` });
      actions.toast("The attendance (without names or emails) is in the task box for Data Desk.");
    } catch {
      actions.toast("That didn't work. Download the kit and give Data Desk the CSV.");
    }
  };
  const maxDay = Math.max(1, ...rc.byDay.map((d) => d.n)), maxArr = Math.max(1, ...rc.arrivals.map((d) => d.n));
  return (
    <div className="ev-recap">
      <div className="ev-tiles">
        <div><b>{rc.going}</b><span>said yes</span></div>
        <div><b>{rc.checkedIn}</b><span>checked in</span></div>
        <div><b>{rc.showRate != null ? `${rc.showRate}%` : "–"}</b><span>came</span></div>
        <div><b>{rc.responses}</b><span>feedback{rc.responseRate != null ? ` · ${rc.responseRate}%` : ""}</span></div>
        <div><b>{rc.questionsAsked}</b><span>questions · {rc.votes} votes</span></div>
      </div>
      {rc.byDay.length > 0 && (
        <div className="ev-bars"><h5>RSVPs by day</h5>{rc.byDay.map((d) => <div key={d.day}><span>{new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}</span><em><i style={{ width: `${(d.n / maxDay) * 100}%` }} /></em><b>{d.n}</b></div>)}</div>
      )}
      {rc.arrivals.length > 0 && (
        <div className="ev-bars"><h5>Arrivals at the door</h5>{rc.arrivals.map((d) => <div key={d.at}><span>{d.at}</span><em><i style={{ width: `${(d.n / maxArr) * 100}%` }} /></em><b>{d.n}</b></div>)}</div>
      )}
      {rc.ratings.map((x) => (
        <div key={x.q} className="ev-stat"><b>{x.q}</b> {x.avg != null ? `${x.avg} / 5` : "–"} <span className="muted">({x.n}: {x.dist.map((n, i) => `${i + 1}★ ${n}`).join(" · ")})</span></div>
      ))}
      {rc.top.length > 0 && (
        <>
          <h5>What the room asked most</h5>
          <ol className="ev-regs">{rc.top.map((q) => <li key={q.id}>{q.text} <span className="muted">({q.votes} {q.votes === 1 ? "vote" : "votes"})</span></li>)}</ol>
        </>
      )}
      <p className="muted small">Every number is worked out in code from this event's real guest list, check-ins, feedback and questions.</p>
      <div className="ev-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => void pdf()}>{busy ? "Making it…" : "Recap (.pdf)"}</button>
        <button type="button" className="btn ghost" onClick={() => copy(md, "The recap is copied.")}>Copy as text</button>
        <button type="button" className="btn ghost" onClick={toPodcast}>A recap episode (Podcast Studio)</button>
        <button type="button" className="btn ghost" onClick={() => void toData()}>Attendance to Data Desk</button>
      </div>
    </div>
  );
}

/** For the kit: the questions as a spreadsheet. */
export const qnaCsv = (qs: Question[]) => csv([["question", "votes", "state", "asked_at"], ...qs.map((q) => [q.text, q.votes, q.state, new Date(q.at * 1000).toISOString()])]);
