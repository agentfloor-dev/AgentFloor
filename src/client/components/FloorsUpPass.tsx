// Floors 1 and 2 pass work up, in the browser: your shop's order export to Data Desk, one clean row per item sold
// with the cost from the product sheet (Owen → Dorian); launch day to Events Desk as an online launch night (Marcus →
// Sloane); Creative Studio's idea and script to Podcast Studio as a short trailer, its cover in the look of the lead
// thumbnail (Dante → Quinn); and what an app collects, read from its code, to Legal Desk for a privacy policy and
// terms (Clara → Lorenzo). Each waits in the next desk's task box for your OK.
import { useMemo, useState } from "react";
import type { AppFile } from "../../shared/app";
import type { ProductRow } from "../../shared/commerce";
import { appCollects, collectsCount, collectsLine, fileSlug, ideaLine, launchEventDraft, ordersCsv, privacyDraft, shopOrders, trailerDoc, trailerDraft, type LaunchFacts, type ShopOrders } from "../../shared/floorsup";
import { readAttachment } from "../docs/attach";
import { handoffs } from "../handoffs";
import { actions } from "../store";
import type { Creative } from "../creative/level2";
import { Sent } from "./Handoffs";

const short = (d: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
/** money with the export's own symbol (none when the export doesn't say) */
const money = (n: number, sym: string) => `${sym}${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const CODE: Record<string, string> = { "€": "EUR", "£": "GBP", "¥": "JPY" };
const plural = (n: number, w: string) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;
const COL_LABEL = { order: "order number", email: "customer email", product: "product", qty: "quantity", channel: "channel" } as const;

/** Commerce → Data: the shop's order export, tidied by Owen, for Data Desk to read in the browser. */
export function SendOrders({ shop, items }: { shop: string; items: ProductRow[] }) {
  const [read, setRead] = useState<{ file: string; s: ShopOrders } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = async (f: File) => {
    setBusy(true);
    setErr("");
    try {
      const a = await readAttachment(f);
      if (a.kind !== "sheet") throw new Error(`${f.name} isn't a CSV or Excel file.`);
      let last = "";
      for (const sh of a.sheets) {
        const s = shopOrders(sh.rows, { items });
        if ("error" in s) last = s.error;
        else return setRead({ file: f.name, s });
      }
      setRead(null);
      setErr(last || "Owen couldn't read that file.");
    } catch (e) {
      setRead(null);
      setErr(e instanceof Error ? e.message : "Owen couldn't read that file.");
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    if (!read) return;
    const s = read.s;
    const csv = ordersCsv(s);
    const title = `${shop}'s orders, ${short(s.from)} to ${short(s.to)}`;
    handoffs.send(
      "orders",
      {
        business: shop,
        title,
        detail: `${plural(s.orders, "order")}, ${plural(s.rows.length - csv.cut, "line")}, ${money(s.revenue, s.symbol)}${s.channels.length > 1 ? ` across ${s.channels.length} channels` : ""}${s.costed ? `; cost from the product sheet on ${s.costed} lines` : ""}. Emails stay in this browser.`,
        currency: CODE[s.symbol] ?? "USD",
        task: {
          draft: `${shop}'s orders, ${short(s.from)} to ${short(s.to)}: one row per item sold (date, order, channel, product, quantity, revenue${s.costed ? ", cost and profit" : ""}${s.customers ? ", customer email" : ""}), cancelled and refunded orders left out. Who comes back, which channel grows, which products bring the money${s.costed ? " and the profit" : ""}, and which days don't look like the others?`,
          file: { name: `${fileSlug(shop)}-orders.csv`, kind: "csv", text: csv.text },
        },
      },
      `Your shop's orders, ${plural(s.orders, "order")}, to read like data.`,
      title,
    );
  };
  const s = read?.s;
  return (
    <section className="studio-card hof-send">
      <header>
        <b>Send your orders to Data Desk</b>
        <span className="muted small">Owen reads your shop's order export (Shopify, WooCommerce, Etsy or any CSV) in your browser and takes it to Dorian on floor 5 as one clean row per item sold, cancelled and refunded orders left out, with each product's cost from this kit's product sheet. Data Desk shows who comes back, which channel grows and the days that stand out.</span>
      </header>
      <div className="fin-bar">
        <label className={`btn small ${busy ? "disabled" : ""}`}>
          {busy ? "Reading…" : read ? "Pick another export" : "Pick the order export"}
          <input type="file" accept=".csv,.xlsx,.xls,text/csv" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ""; }} />
        </label>
      </div>
      {err && <p className="studio-err small">{err}</p>}
      {s && (
        <>
          <p className="small">
            <b>{read!.file}</b>: <b>{plural(s.orders, "order")}</b> in {plural(s.rows.length, "line")}, {short(s.from)} to {short(s.to)}, <b>{money(s.revenue, s.symbol)}</b>
            {s.customers ? <> from {plural(s.customers, "customer")}</> : null}
            {s.skipped ? <span className="muted"> · {plural(s.skipped, "line")} left out (cancelled, refunded, or no date or amount)</span> : null}
          </p>
          <ul className="hof-found muted">
            <li>Channels: {s.channels.join(", ")}</li>
            <li>{s.costed ? `Cost from the product sheet on ${s.costed} of ${s.rows.length} lines` : "No product here matches the product sheet, so there's no cost or profit column"}</li>
            {s.missing.length > 0 && <li>Not in the export: {s.missing.map((c) => COL_LABEL[c as keyof typeof COL_LABEL] ?? c).join(", ")}</li>}
          </ul>
          <div className="fin-bar"><button type="button" className="btn small primary" onClick={send}>Send the orders to Data Desk</button></div>
        </>
      )}
      <Sent kind="orders" />
    </section>
  );
}

/** Launch → Events: launch day, as an online launch night. */
export function SendLaunchEvent({ facts }: { facts: LaunchFacts }) {
  const send = () => {
    const title = `${facts.product}: the launch event`;
    handoffs.send(
      "launch-event",
      { business: facts.product, title, detail: `An online launch night${facts.date ? ` on ${short(facts.date)}` : ""}${facts.time ? ` at ${facts.time} (${facts.tz})` : ""}: why you made it, a live demo and live Q&A, with QR tickets.`, currency: "USD", task: { draft: launchEventDraft(facts) } },
      `Launch day for ${facts.product}, as an event.`,
      title,
    );
  };
  return (
    <section className="studio-card hof-send">
      <header>
        <b>Make launch day an event</b>
        <span className="muted small">Marcus takes the launch-day board to Sloane on floor 5: an online launch night on {facts.date ? short(facts.date) : "launch day"}{facts.time ? ` at ${facts.time}` : ""}, with QR tickets, a live screen and live Q&A. Change the day on the board above first if you need to.</span>
      </header>
      <div className="fin-bar"><button type="button" className="btn small primary" onClick={send}>Send to Events Desk</button></div>
      <Sent kind="launch-event" title={`${facts.product}: the launch event`} />
    </section>
  );
}

/** Creative → Podcast: the idea and the script as a short trailer for a show, the cover in the lead thumbnail's look. */
export function SendTrailer({ kit }: { kit: Creative }) {
  const [show, setShow] = useState("");
  const concept = kit.sections.find((s) => s.role === "concept")?.markdown ?? "";
  const script = kit.sections.find((s) => s.role === "script")?.markdown ?? "";
  const pick = kit.thumbPick ?? 0;
  const lead = (pick > 0 ? kit.concepts?.[pick - 1] : undefined) ?? kit.thumbnail;
  if (!script) return null;
  const idea = ideaLine(concept, kit.idea);
  const send = () => {
    const name = show.trim();
    if (!name) return actions.toast("Give the show a name first.");
    const title = `A trailer for “${name.slice(0, 60)}”`;
    handoffs.send(
      "trailer",
      {
        business: name,
        title,
        detail: `About two minutes, from Dante's hook and Hazel's script${lead ? ", with the cover in the look of the lead thumbnail" : ""}.`,
        currency: "USD",
        task: { draft: trailerDraft({ show: name, idea, look: lead?.prompt }), file: { name: `${fileSlug(name)}-trailer-script.txt`, kind: "doc", text: trailerDoc({ idea: kit.idea, concept, script }) } },
      },
      `A trailer for ${name}, from our script.`,
      title,
    );
  };
  return (
    <section className="studio-card hof-send">
      <header>
        <b>Make it a podcast trailer</b>
        <span className="muted small">Dante takes the idea and Hazel's script to Quinn on floor 5: a trailer episode of about two minutes with Nina and Max's voices, and Bea paints a square cover in the look of the thumbnail you picked to lead.</span>
      </header>
      <div className="fin-form hof-grid">
        <label>The show<input value={show} maxLength={80} placeholder="Your podcast's name" onChange={(e) => setShow(e.target.value)} /></label>
      </div>
      <div className="fin-bar"><button type="button" className="btn small primary" disabled={!show.trim()} onClick={send}>Send to Podcast Studio</button></div>
      <Sent kind="trailer" />
    </section>
  );
}

/** App Studio → Legal: what the app collects, read from its code, for a privacy policy and terms. */
export function SendPrivacy({ app, pitch, audience, html, files }: { app: string; pitch: string; audience: string; html: string; files: AppFile[] }) {
  const c = useMemo(() => appCollects(html, files), [html, files]);
  const send = () => {
    const title = `${app}: privacy policy and terms`;
    handoffs.send(
      "privacy",
      { business: app, title, detail: `Read from the app's code: ${collectsLine(c)}.`, currency: "USD", task: { draft: privacyDraft({ app, pitch, audience, c }) } },
      `${app} needs a privacy policy: here's what it collects.`,
      title,
    );
  };
  const rows: [string, string[]][] = [
    ["People enter", c.fields],
    ["Kept", c.storage],
    ["Database tables", c.tables],
    ["Also uses", c.extras],
    ["Talks to", c.hosts],
  ];
  return (
    <section className="studio-card hof-send">
      <header>
        <b>Privacy policy and terms</b>
        <span className="muted small">Clara takes what the app collects to Lorenzo at Legal Desk on floor 4. It's read from the app's code here, so the policy says only what the app does.</span>
      </header>
      <ul className="hof-found">
        {rows.filter(([, v]) => v.length).map(([k, v]) => <li key={k}><b>{k}:</b> {v.join(", ")}</li>)}
        {!collectsCount(c) && <li className="muted">Nothing personal found in the code: no forms, storage or outside services.</li>}
      </ul>
      <div className="fin-bar"><button type="button" className="btn small primary" onClick={send}>Send to Legal Desk</button></div>
      <Sent kind="privacy" title={`${app}: privacy policy and terms`} />
    </section>
  );
}
