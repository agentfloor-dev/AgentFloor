// Floor 5 passes work, in the browser: Data Desk's monthly report to Podcast Studio as a short episode (Oona → Jude),
// the best customers to Events Desk as the guest list for a thank-you night (Tariq → Juno, emails kept here), an
// event series to Data Desk as one row per night (Ivy → Marlow, nobody named) and a show's listens to Data Desk
// (Quinn → Rhea, counts only). Each waits in the next desk's tray until you say OK; then it goes in its task box.
import { useMemo, useState } from "react";
import type { DataKit } from "../../shared/datadesk";
import { guestList, monthMarkdown, type Level2 } from "../../shared/datadesk2";
import { whenText, type EventKit } from "../../shared/events";
import type { SeriesOwnerRes } from "../../shared/eventslive";
import { FLOOR5, inviteCsv, listenRows, listensCsv, seriesCsv, seriesNights } from "../../shared/floor5";
import { DESKS, isTaskDesk, TASK_DESK, type Handoff } from "../../shared/handoff";
import type { PodcastStats } from "../../shared/podcast";
import { TEAM_BY_ID } from "../../shared/team";
import { readAttachment, type Attachment } from "../docs/attach";
import { handoffs, useHandoffs } from "../handoffs";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore, type Result } from "../store";
import { Sent } from "./Handoffs";

const first = (id: string) => TEAM_BY_ID[id as keyof typeof TEAM_BY_ID]?.name.split(" ")[0] ?? id;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-+$/, "") || "file";
const short = (d: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
/** "Dec 10", with the year only when it isn't this year. */
const lastDay = (d: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.slice(0, 4) !== String(new Date().getFullYear()) ? { year: "numeric" } : {}), timeZone: "UTC" }) : "");
async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}

/** "Tidewell Coffee Orders, July to December 2026" → "Tidewell Coffee": the business, from the kit's name. */
const businessOf = (name: string) => name.split(/[,:(]/)[0].replace(/\s+(orders?|sales|export|exports|data|transactions?|customers?|report)$/i, "").trim() || name;

/** A Thursday evening about three weeks out, for the thank-you night (you can change it in the task box). */
function thursdayIn3Weeks(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 21);
  d.setDate(d.getDate() + ((4 - d.getDay() + 7) % 7));
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

// ---- senders ------------------------------------------------------------------------------------------------

/** Data → Podcast: the monthly report (figures and Oona's notes, no customer named) as a short episode. */
export function SendMonthEpisode({ kit, l2 }: { kit: DataKit; l2: Level2 }) {
  const m = l2.month;
  if (!m) return null;
  const send = () => {
    const md = monthMarkdown(kit.name, l2, kit.monthNotes);
    const title = `${m.label}: the monthly report`;
    const pct = m.pct == null ? "" : `, ${m.pct > 0 ? "+" : ""}${m.pct}% on the month before`;
    handoffs.send(
      "month-episode",
      {
        business: kit.name,
        title,
        detail: `A short episode from Data Desk's report on ${m.label}${pct}. Every figure comes from the report.`,
        currency: "USD",
        task: {
          draft: `A short episode on ${m.label} for ${kit.name}: what the month's figures say, what changed on the month before and what to do next. Every number comes from Data Desk's monthly report in the file: say where each one comes from, round nothing up and add no number that isn't there.`,
          file: { name: `${slug(m.label)}-report.md`, kind: "doc", text: md },
        },
      },
      `${m.label}'s report, for a short episode: every figure is in it.`,
      title,
    );
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send to Podcast Studio</b>
        <span className="muted small">Oona takes this report to Jude for a short episode: Nina and Max talk the month through, every number from the report. No customer is named in it.</span>
      </div>
      <div className="fin-bar"><button type="button" className="btn small primary" onClick={send}>Send {m.label} to Podcast Studio</button></div>
      <Sent kind="month-episode" title={`${m.label}: the monthly report`} />
    </div>
  );
}

/** Data → Events: the best customers as the guest list for a thank-you night. The emails stay in this browser. */
export function SendGuests({ kit }: { kit: DataKit }) {
  const [n, setN] = useState<number>(20);
  const gl = useMemo(() => guestList(kit.table, n), [kit.table, n]);
  if (!gl || !gl.guests.length) return null;
  const withEmail = gl.guests.filter((g) => g.email).length;
  const send = () => {
    if (!withEmail) return actions.toast("No emails for these customers in the file. Join a customer file with an email column first (Join).");
    const count = gl.guests.length;
    const title = `${count} best customers for a thank-you night`;
    handoffs.send(
      "guests",
      {
        business: kit.name,
        title,
        detail: `${withEmail} with an email, matched by “${gl.customerCol}”. The list stays in this browser: Events Desk is only told how many.`,
        currency: "USD",
        guests: gl.guests,
        task: { draft: `A thank-you night for the ${count} best customers of ${businessOf(kit.name)}, on ${thursdayIn3Weeks()}, 6 to 8 pm: a relaxed evening to say thanks, invited by email, about ${count} guests. Keep it small and personal.` },
      },
      `Your ${count} best customers, for a thank-you night.`,
      title,
    );
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send to Events Desk</b>
        <span className="muted small">Tariq takes your best customers to Juno as the guest list for a thank-you night. Their emails stay in this browser: the team plans for how many, never who.</span>
      </div>
      <p className="small">
        The best{" "}
        <select value={n} onChange={(e) => setN(+e.target.value)} aria-label="How many guests">
          {FLOOR5.guests.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>{" "}
        by {gl.measure ?? "orders"}: <b>{gl.guests.length}</b> customer{gl.guests.length === 1 ? "" : "s"}, <b>{withEmail}</b> with an email{gl.emailCol && gl.emailCol !== gl.customerCol ? <span className="muted"> (from “{gl.emailCol}”)</span> : null}.
      </p>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={!withEmail} onClick={send}>Send the guest list to Events Desk</button></div>
      <Sent kind="guests" />
    </div>
  );
}

/** Events → Data: every night of a series, one row each, nobody named. */
export function SendSeries({ info, name, refresh }: { info: SeriesOwnerRes; name: string; refresh: () => Promise<SeriesOwnerRes | null> }) {
  const s0 = useMemo(() => seriesNights(info), [info]);
  const [busy, setBusy] = useState(false);
  if (s0.nights.length < 2) return null;
  const send = async () => {
    // counted again from the guest lists as they are now
    setBusy(true);
    const fresh = await refresh().finally(() => setBusy(false));
    if (!fresh) return actions.toast("The series couldn't be fetched. Please try again.");
    const s = seriesNights(fresh);
    if (s.nights.length < 2) return;
    const series = fresh.series?.name || name;
    const title = `${series}: ${s.nights.length} nights`;
    handoffs.send(
      "series",
      {
        business: series,
        title,
        detail: `${short(s.from)} to ${short(s.to)}: ${s.guests} came at least once, ${s.regulars} came to two or more${s.showRate != null ? `, ${s.showRate}% of those who said yes came` : ""}. One row a night, nobody named.`,
        currency: "USD",
        task: {
          draft: `Every night of the “${series}” series, ${short(s.from)} to ${short(s.to)}: one row per night, nobody named (said yes, came, the show rate, first-timers, people who came back, regulars in the room). ${s.regulars} people came to two or more. How does the show rate move month by month, do people come back, and what should change for the next one?`,
          file: { name: `${slug(series)}-series.csv`, kind: "csv", text: seriesCsv(s) },
        },
      },
      `The whole series, ${s.nights.length} nights, added up. ${s.regulars} regulars.`,
      title,
    );
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send to Data Desk</b>
        <span className="muted small">Ivy takes every night of this series to Marlow: one row a night with who said yes, who came, first-timers, who came back and the regulars. Counts only, nobody named.</span>
      </div>
      <p className="small"><b>{s0.nights.length}</b> nights · <b>{s0.guests}</b> came at least once · <b>{s0.regulars}</b> came to two or more{s0.showRate != null ? <> · <b>{s0.showRate}%</b> came of those who said yes</> : null}</p>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={busy} onClick={() => void send()}>{busy ? "Counting…" : "Send the series to Data Desk"}</button></div>
      <Sent kind="series" />
    </div>
  );
}

/** Podcast → Data: the show's listens by day, episode and where, as a trend. Counts only. */
export function SendListens({ stats, show }: { stats: PodcastStats; show: string }) {
  const l = useMemo(() => listenRows(stats), [stats]);
  if (l.days < 2) return <p className="muted small">Once listens come in on two or more days, Quinn can take them to Data Desk as a trend.</p>;
  const send = () => {
    const title = `Listens to “${show}”`;
    handoffs.send(
      "listens",
      {
        business: show,
        title,
        detail: `${l.total} listens on ${l.days} days, ${short(l.from)} to ${short(l.to)}${l.top ? `; most: ${l.top.episode} (${l.top.listens})` : ""}. Counts only, no listener.`,
        currency: "USD",
        task: {
          draft: `The listens of the podcast “${show}”, ${short(l.from)} to ${short(l.to)}: one row per day, episode and where it was played (counts only, no listener). Which episodes keep people listening, how does each week compare with the one before, and where do the listens come from?`,
          file: { name: `${slug(show)}-listens.csv`, kind: "csv", text: listensCsv(l) },
        },
      },
      `The show's listens, ${l.total} of them, by episode and week.`,
      title,
    );
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send to Data Desk</b>
        <span className="muted small">Quinn takes the listens to Rhea: one row a day for each episode and where it played, for a trend by week and by episode. Counts only.</span>
      </div>
      <div className="fin-bar"><button type="button" className="btn small primary" onClick={send}>Send the listens to Data Desk</button></div>
      <Sent kind="listens" />
    </div>
  );
}

// ---- taking it: the tray in the task box ---------------------------------------------------------------------

async function attachmentOf(f: NonNullable<Handoff["task"]>["file"]): Promise<Attachment | null> {
  if (!f) return null;
  if (f.kind === "csv") return readAttachment(new File([f.text], f.name, { type: "text/csv" }));
  return { kind: "doc", name: f.name, size: f.text.length, format: "docx", pages: [{ page: 1, text: f.text }], estimatedPages: false, buf: new ArrayBuffer(0) };
}

/** OK: the handoff goes into the task box of the desk that takes it (and the composer switches to that desk). */
export async function takeHandoff(h: Handoff): Promise<boolean> {
  if (!h.task || !isTaskDesk(h.to)) return false;
  if (useStore.getState().running) {
    actions.toast("The team is busy. Try again when they're done.");
    return false;
  }
  try {
    const attachment = await attachmentOf(h.task.file);
    useStore.setState({ outputKind: TASK_DESK[h.to], attachment, draft: h.task.draft });
    handoffs.done(h.id, "added", "task");
    actions.toast(`It's in the task box for ${DESKS[h.to].name}. Change anything, then send it.`);
    document.getElementById("task")?.focus();
    return true;
  } catch {
    actions.toast("That didn't work. Please try again.");
    return false;
  }
}

/** Above the task box: what other desks on floor 5 sent this one, waiting for your OK. */
export function TaskTray() {
  const outputKind = useStore((s) => s.outputKind);
  const list = useHandoffs((s) => s.list);
  const waiting = list.filter((h) => h.status === "waiting" && h.task && isTaskDesk(h.to) && TASK_DESK[h.to] === outputKind);
  if (!waiting.length) return null;
  return (
    <div className="hof-tasktray" aria-label="From other desks">
      {waiting.slice(0, 3).map((h) => (
        <div key={h.id} className="hof-taskcard">
          <div className="small">
            <span className={`hof-desk d-${h.from}`}>{DESKS[h.from].name}</span> <b>{first(h.by)}</b> brought <b>{h.title}</b>
            <div className="muted">{h.detail}</div>
          </div>
          <div className="hof-taskbtns">
            <button type="button" className="btn small primary" onClick={() => void takeHandoff(h)}>Put it in the task box</button>
            <button type="button" className="btn small ghost" onClick={() => handoffs.done(h.id, "dismissed")}>Not now</button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---- the guest list on an event kit --------------------------------------------------------------------------

const fill = (s: string, url?: string) => s.replace(/\[link to the event page\]/gi, url ?? "[link to the event page]");

/** On the Invites tab: the guest list from Data Desk, used for this event once you say so, and the invite to each. */
export function GuestInvites({ r, kit }: { r: Result; kit: EventKit }) {
  const list = useHandoffs((s) => s.list);
  // the newest list of each kind (a list sent again replaces the older one here)
  const offers = list
    .filter((h) => h.kind === "guests" && h.status !== "dismissed" && h.guests?.some((g) => g.email))
    .filter((h, i, all) => all.findIndex((x) => x.business === h.business && x.title === h.title) === i)
    .filter((h) => kit.invitees?.from !== h.id);
  const inv = kit.invitees;
  const save = (next: EventKit["invitees"] | undefined) => {
    const cur = useStore.getState().results.find((x) => x.id === r.id)?.extra;
    if (cur?.kind === "events") actions.updateExtra(r.id, { ...cur, kit: { ...cur.kit, invitees: next } });
  };
  const use = (h: Handoff) => {
    const guests = (h.guests ?? []).filter((g) => g.email).map((g) => ({ email: g.email!, orders: g.orders, last: g.last }));
    save({ from: h.id, guests, at: Date.now() });
    if (h.status === "waiting") handoffs.done(h.id, "added", r.id);
    actions.toast(`${guests.length} guests on this event's invite list.`);
  };
  if (!inv && !offers.length) return null;
  const url = kit.published?.url;
  const subject = kit.comms?.invite.subject ?? kit.plan.name;
  const body = fill(kit.comms?.invite.body ?? "", url);
  return (
    <section className="hof-guests">
      <h5>Guest list from Data Desk</h5>
      {offers.map((h) => (
        <div key={h.id} className="hof-taskcard">
          <div className="small">
            <span className="hof-desk d-data">Data Desk</span> <b>{first(h.by)}</b> brought <b>{h.title}</b>
            <div className="muted">{h.business} · {h.guests!.filter((g) => g.email).length} with an email</div>
          </div>
          <div className="hof-taskbtns"><button type="button" className="btn small primary" onClick={() => use(h)}>{inv ? "Use this list instead" : "Invite them to this event"}</button></div>
        </div>
      ))}
      {inv && (
        <>
          <p className="small"><b>{inv.guests.length}</b> guests to invite{kit.plan.date ? ` to ${whenText(kit.plan)}` : ""}. {url ? "The invite below goes with the event page's link." : "Publish the event page and its link goes in the invite."}</p>
          <div className="dd-rows">
            <table className="ev-table hof-guest-table">
              <thead><tr><th>Email</th><th>Orders</th><th>Last</th><th></th></tr></thead>
              <tbody>
                {inv.guests.map((g) => (
                  <tr key={g.email}>
                    <td>{g.email}</td>
                    <td>{g.orders}</td>
                    <td className="nw">{lastDay(g.last)}</td>
                    <td><a className="link-btn small" href={`mailto:${encodeURIComponent(g.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>Write</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="dd-btns">
            <button type="button" className="btn small" onClick={() => void copy(inv.guests.map((g) => g.email).join(", "), "Emails copied: paste them in Bcc.")}>Copy the emails (for Bcc)</button>
            <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([inviteCsv(inv.guests, subject, body)], { type: "text/csv" }), `${slug(kit.plan.name)}-invite-list.csv`)}>Invite list for mail merge (CSV)</button>
            <button type="button" className="btn small ghost" onClick={() => save(undefined)}>Take the list off</button>
          </p>
          <p className="muted small">The list never left this browser: Events Desk planned for how many, not who. We don't send the emails: you do, from your own address.</p>
        </>
      )}
    </section>
  );
}
