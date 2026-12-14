// Floors 4 and 5 pass work, in the browser: Finance Desk's books to Data Desk (Caleb → Tariq, in its task box),
// Data Desk's sales forecast into Finance Desk's cash flow (Marlow → Malik), an event's budget into the cash flow as
// planned spending (Nico → Tomas), and a guest release from Legal Desk before recording (Quinn → Declan, in Legal's
// task box). Each waits for your OK at the desk that takes it.
import { useMemo, useState } from "react";
import { fmt } from "../../shared/datadesk";
import type { Forecast } from "../../shared/datadesk2";
import { money, type FinanceKit } from "../../shared/finance";
import { booksCsv, booksRows, budgetFlows, FLOORS45, forecastFlows, forecastWeeks, releaseDraft } from "../../shared/floors45";
import { parseDay } from "../../shared/handoff";
import { handoffs } from "../handoffs";
import { actions } from "../store";
import { Sent } from "./Handoffs";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-+$/, "") || "file";
const short = (d: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
const today = () => new Date().toISOString().slice(0, 10);
/** "Tidewell Coffee Roasters' business account, August to…" → "Tidewell Coffee Roasters" */
const businessName = (s: string) => s.split(/[,:(…]/)[0].replace(/['’]s?\s+(business\s+)?(bank\s+)?(account|books|bank|statement|transactions?)\b.*$/i, "").trim();

/** Finance → Data: the books, one row per transaction (no descriptions), for Data Desk to read in the browser. */
export function SendBooks({ kit }: { kit: FinanceKit }) {
  const b = useMemo(() => booksRows(kit.txns), [kit.txns]);
  if (b.rows.length < 2) return null;
  const business = businessName(kit.business) || kit.file?.name.replace(/\.[a-z]+$/i, "") || "the business";
  const send = () => {
    const title = `The books of ${business}, ${short(b.from)} to ${short(b.to)}`;
    handoffs.send(
      "books",
      {
        business,
        title,
        detail: `${b.rows.length} transactions over ${b.months} month${b.months === 1 ? "" : "s"}: ${money(b.moneyIn, kit.currency)} in, ${money(b.moneyOut, kit.currency)} out${b.top ? `; most out: ${b.top.category}` : ""}. Merchants and categories only, no descriptions.`,
        currency: kit.currency,
        task: {
          draft: `The books of ${business}, ${short(b.from)} to ${short(b.to)}: one row per transaction (the ledger row, date, merchant, category, in or out, amount${b.rows.some((r) => r.account) ? ", account" : ""}), transfers between our own accounts left out. Where does the money go each month, which categories grew or shrank, which months don't look like the others, and what should we look at first?`,
          file: { name: `${slug(business)}-books.csv`, kind: "csv", text: booksCsv(b) },
        },
      },
      `The books, ${b.rows.length} transactions, to read like data.`,
      title,
    );
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send to Data Desk</b>
        <span className="muted small">Caleb takes the books to Tariq on floor 5: one row per transaction with the date, merchant, category, in or out and the amount. No descriptions. Data Desk reads it in your browser, like any file.</span>
      </div>
      <p className="small">
        <b>{b.rows.length}</b> transactions, {short(b.from)} to {short(b.to)}
        {b.transfers ? <span className="muted"> · {b.transfers} transfer{b.transfers === 1 ? "" : "s"} between your accounts left out</span> : null}
        {b.cut ? <span className="muted"> · the oldest {b.cut} left out to fit</span> : null}
      </p>
      <div className="fin-bar"><button type="button" className="btn small primary" onClick={send}>Send the books to Data Desk</button></div>
      <Sent kind="books" title={`The books of ${business}, ${short(b.from)} to ${short(b.to)}`} />
    </div>
  );
}

/** Data → Finance: the sales forecast, week by week, into the cash flow in place of the usual income. */
export function SendForecast({ fc, name }: { fc: Forecast; name: string }) {
  const t = today();
  const weeks = useMemo(() => forecastWeeks(fc, t), [fc, t]);
  const [careful, setCareful] = useState(false);
  if (fc.unit !== "money") return null;
  if (!weeks.length) return <p className="muted small">The forecast ends before today, so there's nothing for Finance Desk's cash flow. Attach a newer file and it can go to Malik.</p>;
  const f = (v: number) => fmt(v, fc.unit, fc.symbol);
  const total = weeks.reduce((s, w) => s + (careful ? w.low : w.likely), 0);
  const send = () => {
    const flows = forecastFlows(weeks, careful, fc.measure ?? "");
    if (!flows.length) return actions.toast("The forecast is zero for these weeks.");
    const title = `Sales forecast: ${name.slice(0, 60)}`;
    handoffs.send(
      "forecast",
      {
        business: name,
        title,
        detail: `${f(total)} over ${weeks.length} week${weeks.length === 1 ? "" : "s"} from ${short(weeks[0].start)} (${careful ? "the careful end of the range" : "the likely figure"}): in place of the usual income for those weeks in the cash flow.`,
        currency: "USD",
        flows,
      },
      `The next ${weeks.length} weeks of sales, for the cash flow: ${f(total)}.`,
      title,
    );
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send to Finance Desk</b>
        <span className="muted small">Marlow takes the forecast to Malik on floor 4: each week's sales go into the 13-week cash flow in place of the usual monthly average, once you add them there.</span>
      </div>
      <div className="hof-radio">
        <label><input type="radio" checked={!careful} onChange={() => setCareful(false)} /> The likely figure: <b>{f(weeks.reduce((s, w) => s + w.likely, 0))}</b></label>
        <label><input type="radio" checked={careful} onChange={() => setCareful(true)} /> Careful, the low end of the range: <b>{f(weeks.reduce((s, w) => s + w.low, 0))}</b></label>
      </div>
      <p className="muted small">{weeks.length} week{weeks.length === 1 ? "" : "s"} from today, {short(weeks[0].start)} to {short(weeks[weeks.length - 1].end)}. Weeks the forecast doesn't reach keep the usual average.</p>
      <div className="fin-bar"><button type="button" className="btn small primary" onClick={send}>Send the forecast to Finance Desk</button></div>
      <Sent kind="forecast" title={`Sales forecast: ${name.slice(0, 60)}`} />
    </div>
  );
}

/** Events → Finance: the budget's lines as planned spending on the night. */
export function SendBudget({ event, date, rows, total, currency }: { event: string; date: string; rows: { item: string; line: number }[]; total: number; currency: string }) {
  const [day, setDay] = useState(date);
  const d = parseDay(day);
  const lines = rows.filter((r) => r.line > 0);
  if (!lines.length) return null;
  const send = () => {
    if (!d) return actions.toast("Pick the day the money goes out (YYYY-MM-DD).");
    const flows = budgetFlows(event, lines, d);
    const title = `${event}: the budget`;
    handoffs.send(
      "budget",
      {
        business: event,
        title,
        detail: `${money(total, currency)} in ${flows.length} line${flows.length === 1 ? "" : "s"}, planned for ${short(d)}: into the cash flow as money out. Nico's prices are estimates until the suppliers quote.`,
        currency,
        flows,
      },
      `The budget for ${event}: ${money(total, currency)}, planned for ${short(d)}.`,
      title,
    );
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Send to Finance Desk</b>
        <span className="muted small">Nico takes the budget to Tomas on floor 4: each line goes into the cash flow as money out on the day, before the bills come.</span>
      </div>
      <p className="small">
        <b>{lines.length > FLOORS45.budgetLines ? FLOORS45.budgetLines : lines.length}</b> line{lines.length === 1 ? "" : "s"}, <b>{money(total, currency)}</b>, on{" "}
        <input className="hof-day" value={day} placeholder="YYYY-MM-DD" maxLength={10} aria-label="The day the money goes out" onChange={(e) => setDay(e.target.value)} />
        {!date && <span className="muted"> (the event has no date yet: pick one)</span>}
      </p>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={!d} onClick={send}>Send the budget to Finance Desk</button></div>
      <Sent kind="budget" title={`${event}: the budget`} />
    </div>
  );
}

/** Podcast → Legal: a guest release to sign before recording. The guest's name stays a blank until they sign. */
export function SendRelease({ show, episode }: { show: string; episode?: string }) {
  const [ep, setEp] = useState(episode ?? "");
  const [day, setDay] = useState("");
  const [video, setVideo] = useState(true);
  const send = () => {
    const d = parseDay(day);
    const title = `A guest release for “${show}”${ep.trim() ? `: ${ep.trim().slice(0, 60)}` : ""}`;
    handoffs.send(
      "release",
      {
        business: show,
        title,
        detail: `For the guest to sign online before you record${d ? ` on ${short(d)}` : ""}. Their name stays a blank until they sign.`,
        currency: "USD",
        task: { draft: releaseDraft({ show, episode: ep, date: d, video }) },
      },
      `A guest release for ${show}, to sign before you record.`,
      title,
    );
  };
  return (
    <div className="hof-send">
      <div className="hof-head">
        <b>Ask Legal Desk for a guest release</b>
        <span className="muted small">Quinn takes it to Declan on floor 4. He drafts a one-page release, and your guest signs it online with Legal Desk's e-sign before you record.</span>
      </div>
      <div className="fin-form hof-grid">
        <label>Episode<input value={ep} maxLength={80} placeholder="Next episode" onChange={(e) => setEp(e.target.value)} /></label>
        <label>Recording day<input value={day} maxLength={10} placeholder="YYYY-MM-DD (optional)" onChange={(e) => setDay(e.target.value)} /></label>
      </div>
      <label className="small"><input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} /> It goes out as video too</label>
      <div className="fin-bar"><button type="button" className="btn small primary" onClick={send}>Send to Legal Desk</button></div>
      <Sent kind="release" />
    </div>
  );
}
