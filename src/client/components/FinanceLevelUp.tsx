// Finance Desk level 2: from a finance kit to books an accountant can close. Invoices the client opens and
// pays on the owner's own checkout (status and Leila's reminders by date), receipt photos read and matched to
// bank lines by code, several accounts with the transfers between them spotted, the month close with
// Evelyn's read, and the accountant pack with QuickBooks and Xero files checked by code.
import { useEffect, useMemo, useState } from "react";
import { icsCalendar } from "../../shared/commerce";
import { FINANCE_LIMITS, money, readTransactions, type Books, type FinanceKit } from "../../shared/finance";
import {
  ACCOUNT_BASE,
  checkImportCsv,
  closeFacts,
  closeMarkdown,
  FIN2,
  fillReminder,
  invoiceDataSchema,
  invoiceStatus,
  invoiceTotal,
  matchReceipts,
  missingReceipts,
  monthClose,
  monthlyCloseIcs,
  pairKey,
  quickbooksCsv,
  reminderDue,
  reminderPlan,
  relinkTransfers,
  tagAccount,
  transfersOf,
  xeroCsv,
  type AccountInfo,
  type DateFormat,
  type InvoiceData,
  type InvoiceRec,
  type Receipt,
} from "../../shared/financeplus";
import { api, ApiFailure } from "../api";
import { readAttachment } from "../docs/attach";
import { accountantPack, closePdf, keepReceiptPhoto, shrinkReceipt, slugOf, useReceiptPhotos } from "../finance/level2";
import { renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore, type Result, type ResultExtra } from "../store";

type Finance = Extract<ResultExtra, { kind: "finance" }>;
const today = () => new Date().toISOString().slice(0, 10);
const errText = (e: unknown) => (e instanceof ApiFailure ? e.message : (e as Error)?.message || "That didn't work. Please try again.");
const kitOf = (id: string): FinanceKit | null => {
  const cur = useStore.getState().results.find((x) => x.id === id)?.extra;
  return cur?.kind === "finance" ? cur.kit : null;
};
/** Change the kit from its newest copy (a request may finish after another change). */
const saveKit = (id: string, patch: (k: FinanceKit) => Partial<FinanceKit>) => {
  const cur = useStore.getState().results.find((x) => x.id === id)?.extra;
  if (cur?.kind === "finance") actions.updateExtra(id, { ...cur, kit: { ...cur.kit, ...patch(cur.kit) } });
};
const copy = async (t: string, what = "Copied.") => {
  try {
    await navigator.clipboard.writeText(t);
    actions.toast(what);
  } catch {
    actions.toast("Couldn't copy here: select the text and copy it.");
  }
};
const sessionEnded = (ex: Finance) => !ex.token || (ex.tokenExp ?? 0) < Date.now();
const ENDED = "This Finance Desk session has ended (sessions last 3 hours). Ask the desk for a new kit with your file attached.";
const shortDate = (s: number | null) => (s ? new Date(s * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

// ---- 1 invoices clients can pay --------------------------------------------------------------------------------

/** Put an invoice online for the client: checked by code, then by the AI before it's public. */
export async function publishInvoice(id: string, data: InvoiceData, email: string): Promise<boolean> {
  const p = invoiceDataSchema.safeParse(data);
  if (!p.success) {
    actions.toast(p.error.issues[0]?.message ?? "Check the invoice.");
    return false;
  }
  try {
    const res = await api.invoicePublish({ visitorId: useStore.getState().visitorId, invoice: p.data });
    actions.setQuota(res.quota);
    const rec: InvoiceRec = { id: res.id, url: res.url, token: res.token, data: p.data, email: email.trim().slice(0, 120), publishedAt: Date.now(), track: res.track };
    saveKit(id, (k) => ({ invoices: [rec, ...(k.invoices ?? []).filter((x) => x.data.number !== p.data.number || x.id === rec.id)].slice(0, 50) }));
    actions.log(`Leila put invoice ${p.data.number} online for ${p.data.to}. Pay now goes to your own checkout.`, "leila");
    actions.toast("The invoice is online. Copy the link for your client.");
    return true;
  } catch (e) {
    if (e instanceof ApiFailure) actions.setQuota(e.quota);
    actions.toast(errText(e));
    return false;
  }
}

export function InvoiceTracker({ r, ex }: { r: Result; ex: Finance }) {
  const kit = ex.kit;
  const list = kit.invoices ?? [];
  const [busy, setBusy] = useState("");
  const day = today();
  const refresh = async () => {
    const recs = kitOf(r.id)?.invoices ?? [];
    if (!recs.length) return;
    setBusy("refresh");
    const got = await Promise.all(recs.map((x) => api.invoiceStatus(x.id, x.token).then((v) => [x.id, v.track] as const).catch(() => [x.id, undefined] as const)));
    const m = new Map(got);
    saveKit(r.id, (k) => ({ invoices: (k.invoices ?? []).map((x) => (m.get(x.id) !== undefined ? { ...x, track: m.get(x.id)! } : x)) }));
    setBusy("");
  };
  useEffect(() => {
    void refresh();
    // once when the tab opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);
  if (!list.length) return null;
  const setPaid = async (x: InvoiceRec, paid: boolean) => {
    setBusy(x.id);
    try {
      const res = await api.invoicePaid(x.id, x.token, paid);
      saveKit(r.id, (k) => ({ invoices: (k.invoices ?? []).map((y) => (y.id === x.id ? { ...y, track: res.track, paidLocal: undefined } : y)) }));
      if (paid) actions.log(`Invoice ${x.data.number} is paid. Leila stopped its reminders.`, "leila");
    } catch {
      // the page may have expired: keep it here anyway
      saveKit(r.id, (k) => ({ invoices: (k.invoices ?? []).map((y) => (y.id === x.id ? { ...y, paidLocal: paid ? day : undefined } : y)) }));
    }
    setBusy("");
  };
  const remove = async (x: InvoiceRec) => {
    if (!window.confirm(`Take invoice ${x.data.number} offline? The link stops working for ${x.data.to}.`)) return;
    await api.invoiceDelete(x.id, x.token).catch(() => undefined);
    saveKit(r.id, (k) => ({ invoices: (k.invoices ?? []).filter((y) => y.id !== x.id) }));
  };
  const calendar = () => {
    const events = list.flatMap((x) => {
      const st = invoiceStatus(x.data.due, x.track, day, x.paidLocal);
      return reminderPlan(x.data.due, day, st.status === "paid")
        .filter((s) => s.date >= day)
        .map((s) => ({ date: s.date, title: `Send the ${s.tone} reminder: invoice ${x.data.number} (${x.data.to})`, description: `${money(invoiceTotal(x.data.lines), x.data.currency)} was due on ${x.data.due}. Invoice: ${x.url}`, uid: `inv-${x.id}-${s.tone}` }));
    });
    if (!events.length) return actions.toast("No reminders left to send: everything is paid or past its last reminder.");
    downloadBlob(new Blob([icsCalendar(events)], { type: "text/calendar" }), "invoice-reminders.ics");
  };
  return (
    <section className="fin2-invoices">
      <div className="fin-bar">
        <h4>Sent to clients</h4>
        <span className="muted small">Status worked out by code from the due date, when the page was opened and when you mark it paid.</span>
        <button type="button" className="btn small ghost" disabled={!!busy} onClick={() => void refresh()}>{busy === "refresh" ? "Checking…" : "Check again"}</button>
        <button type="button" className="btn small ghost" onClick={calendar}>Reminders in your calendar (.ics)</button>
      </div>
      <ul className="fin2-list">
        {list.map((x) => {
          const st = invoiceStatus(x.data.due, x.track, day, x.paidLocal);
          const total = invoiceTotal(x.data.lines);
          const plan = reminderPlan(x.data.due, day, st.status === "paid");
          const due = reminderDue(plan);
          const next = plan.find((s) => s.when === "next");
          const rem = due ? kit.reminders.find((m) => m.tone === due.tone) ?? kit.reminders[Math.min(kit.reminders.length - 1, ["friendly", "firm", "final"].indexOf(due.tone))] : undefined;
          const filled = rem ? fillReminder(rem, { client: x.data.to, number: x.data.number, amount: money(total, x.data.currency), due: x.data.due, link: x.url, name: x.data.from }) : null;
          const t = x.track;
          return (
            <li key={x.id} className={`fin2-inv ${st.status}`}>
              <div className="fin2-inv-top">
                <span className={`fin2-chip ${st.status}`}>{st.status === "late" ? `${st.daysLate} day${st.daysLate === 1 ? "" : "s"} late` : st.status}</span>
                <b>{x.data.number}</b>
                <span>{x.data.to}</span>
                <span className="num">{money(total, x.data.currency)}</span>
                <span className="muted small">due {x.data.due}</span>
              </div>
              <p className="muted small">
                {t ? (t.views ? `Opened ${t.views}× (first on ${shortDate(t.viewedAt)})` : "Not opened yet") : "The page couldn't be checked (it may have expired)."}
                {t?.payClickedAt ? ` · pressed Pay now on ${shortDate(t.payClickedAt)}` : ""}
                {t?.paidAt ? ` · marked paid on ${shortDate(t.paidAt)}` : x.paidLocal ? ` · marked paid on ${x.paidLocal}` : ""}
                {t?.hidden ? " · hidden after reports" : ""}
              </p>
              {st.status !== "paid" && (due || next) && (
                <div className="fin2-remind">
                  {due && filled ? (
                    <>
                      <span>
                        <b>Leila:</b> send the <span className={`fin-tone ${due.tone}`}>{due.tone}</span> reminder{due.when === "today" ? " today" : ` (due since ${due.date})`}.
                      </span>
                      <a className="btn small primary" href={`mailto:${encodeURIComponent(x.email)}?subject=${encodeURIComponent(filled.subject)}&body=${encodeURIComponent(filled.body)}`}>Email it</a>
                      <button type="button" className="btn small" onClick={() => void copy(`Subject: ${filled.subject}\n\n${filled.body}`, "Reminder copied.")}>Copy</button>
                      <details>
                        <summary className="small">Read it</summary>
                        <pre className="small">{`Subject: ${filled.subject}\n\n${filled.body}`}</pre>
                      </details>
                    </>
                  ) : due ? (
                    <span className="muted small">A reminder is due; ask the desk for a kit again to get Leila's reminders.</span>
                  ) : null}
                  {next && <span className="muted small">Next: the {next.tone} reminder on {next.date}.</span>}
                </div>
              )}
              <div className="result-actions">
                <a className="btn small ghost" href={`${x.url}#owner`} target="_blank" rel="noopener">Open</a>
                <button type="button" className="btn small ghost" onClick={() => void copy(x.url, "Invoice link copied.")}>Copy link</button>
                {st.status === "paid" ? (
                  <button type="button" className="btn small ghost" disabled={busy === x.id} onClick={() => void setPaid(x, false)}>Not paid after all</button>
                ) : (
                  <button type="button" className="btn small" disabled={busy === x.id} onClick={() => void setPaid(x, true)}>Mark paid</button>
                )}
                <button type="button" className="link-btn small" onClick={() => void remove(x)}>Take offline</button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="muted small">The client pays on your own checkout. AgentFloor never takes payments, so mark an invoice paid when the money arrives. Pages stay online for {FIN2.invoiceDays} days.</p>
    </section>
  );
}

// ---- 4 several accounts --------------------------------------------------------------------------------------

const nameOf = (file: string) => file.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 30) || "Account";

export function Accounts({ r, ex }: { r: Result; ex: Finance }) {
  const kit = ex.kit;
  const [busy, setBusy] = useState(false);
  const accounts: AccountInfo[] = kit.accounts ?? [];
  const transfers = useMemo(() => transfersOf(kit.txns), [kit.txns]);
  const byRow = useMemo(() => new Map(kit.txns.map((t) => [t.row, t])), [kit.txns]);
  const moved = transfers.reduce((s, t) => s + t.amount, 0);
  const add = async (files: File[]) => {
    setBusy(true);
    try {
      for (const f of files) {
        const k = kitOf(r.id);
        if (!k) return;
        const accs = k.accounts ?? [];
        if (accs.length >= FIN2.accounts) {
          actions.toast(`Up to ${FIN2.accounts} accounts in one kit.`);
          break;
        }
        const a = await readAttachment(f);
        if (a.kind !== "sheet") {
          actions.toast(`${f.name} isn't a CSV or Excel file.`);
          continue;
        }
        let read: ReturnType<typeof readTransactions> | null = null, err = "";
        for (const s of a.sheets) {
          try {
            read = readTransactions(s.rows);
            break;
          } catch (e) {
            err = (e as Error).message;
          }
        }
        if (!read) {
          actions.toast(`${f.name}: ${err}`);
          continue;
        }
        if (read.currency !== k.currency) {
          actions.toast(`${f.name} is in ${read.currency} and the kit is in ${k.currency}. Add accounts in the same currency.`);
          continue;
        }
        if (k.txns.length + read.txns.length > FINANCE_LIMITS.maxRows * 3) {
          actions.toast(`That's more than ${(FINANCE_LIMITS.maxRows * 3).toLocaleString("en-US")} transactions in one kit. Export a shorter period.`);
          continue;
        }
        // the kit's own file becomes the first account
        let list = accs, txns = k.txns;
        if (!list.length) {
          const main = k.file ? nameOf(k.file.name) : "Main account";
          list = [{ name: main, file: k.file?.name ?? "the kit", n: k.txns.length, first: k.txns[0]?.date ?? "", last: k.txns[k.txns.length - 1]?.date ?? "", endBalance: k.endBalance, currency: k.currency, base: 0 }];
          txns = k.txns.map((t) => ({ ...t, account: main }));
        }
        let name = nameOf(f.name);
        while (list.some((x) => x.name === name)) name = `${name} 2`;
        const base = ACCOUNT_BASE * (Math.max(...list.map((x) => x.base / ACCOUNT_BASE)) + 1);
        const added = tagAccount(read.txns, name, base);
        const info: AccountInfo = { name, file: f.name, n: added.length, first: added[0].date, last: added[added.length - 1].date, endBalance: read.endBalance, currency: read.currency, base };
        const all = [...txns, ...added].sort((x, y) => x.date.localeCompare(y.date) || x.row - y.row);
        const linked = relinkTransfers(all, k.teamCats, k.notPairs ?? []);
        const nextList = [...list, info];
        const bal = nextList.filter((x) => x.endBalance !== null);
        saveKit(r.id, () => ({ txns: linked.txns, accounts: nextList, endBalance: bal.length ? Math.round(bal.reduce((s, x) => s + x.endBalance!, 0) * 100) / 100 : null }));
        actions.log(`Tomas added ${name} (${added.length} transactions) and found ${linked.transfers.length} transfers between your accounts.`, "tomas");
      }
    } catch (e) {
      actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const notTransfer = (out: number, inn: number) => {
    saveKit(r.id, (k) => {
      const notPairs = [...(k.notPairs ?? []), pairKey(out, inn)].slice(-500);
      return { notPairs, txns: relinkTransfers(k.txns, k.teamCats, notPairs).txns };
    });
  };
  const removeAccount = (name: string) => {
    saveKit(r.id, (k) => {
      const list = (k.accounts ?? []).filter((a) => a.name !== name);
      const left = k.txns.filter((t) => t.account !== name);
      const linked = relinkTransfers(left, k.teamCats, k.notPairs ?? []);
      const bal = list.filter((x) => x.endBalance !== null);
      return { accounts: list.length > 1 ? list : undefined, txns: list.length > 1 ? linked.txns : linked.txns.map((t) => ({ ...t, account: undefined })), endBalance: bal.length ? Math.round(bal.reduce((s, x) => s + x.endBalance!, 0) * 100) / 100 : null };
    });
  };
  return (
    <section>
      <p className="small">
        Add the export of each account you have (checking, savings, the card, Stripe or PayPal). Each file is read here, in your browser. Money that leaves one account and arrives in another (same amount, within {FIN2.transferDays} days) is a <b>transfer</b>: it's left out of income and expenses so nothing counts twice.
      </p>
      <div className="fin-table-wrap">
      <table className="fin-table fin2-accounts">
        <thead><tr><th>Account</th><th className="num">Lines</th><th>Period</th><th className="num">Balance</th><th /></tr></thead>
        <tbody>
          {(accounts.length ? accounts : [{ name: kit.file ? nameOf(kit.file.name) : "Main account", file: kit.file?.name ?? "", n: kit.txns.length, first: kit.txns[0]?.date ?? "", last: kit.txns[kit.txns.length - 1]?.date ?? "", endBalance: kit.endBalance, currency: kit.currency, base: 0 }]).map((a) => (
            <tr key={a.name}>
              <td><b>{a.name}</b><div className="muted small">{a.file}</div></td>
              <td className="num">{a.n}</td>
              <td className="fin2-period">{a.first}<br />{a.last}</td>
              <td className="num">{a.endBalance === null ? "–" : money(a.endBalance, kit.currency)}</td>
              <td>{a.base > 0 && <button type="button" className="icon-btn" aria-label={`Remove ${a.name}`} title="Remove this account" onClick={() => removeAccount(a.name)}>×</button>}</td>
            </tr>
          ))}
          {accounts.length > 1 && (
            <tr><td><b>All accounts</b></td><td className="num">{kit.txns.length}</td><td /><td className="num"><b>{kit.endBalance === null ? "–" : money(kit.endBalance, kit.currency)}</b></td><td /></tr>
          )}
        </tbody>
      </table>
      </div>
      <label className={`btn small primary ${busy ? "disabled" : ""}`}>
        {busy ? "Reading…" : "Add another account (CSV or Excel)"}
        <input type="file" accept=".csv,.xlsx,.xls,text/csv" multiple hidden disabled={busy} onChange={(e) => void add([...(e.target.files ?? [])]).finally(() => (e.target.value = ""))} />
      </label>
      {transfers.length > 0 ? (
        <>
          <h4>Transfers between your accounts</h4>
          <p className="small">{transfers.length} transfer{transfers.length === 1 ? "" : "s"}, <b>{money(moved, kit.currency)}</b> moved. Not counted as income or expenses.</p>
          <table className="fin-table">
            <thead><tr><th>Date</th><th>From</th><th>To</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {transfers.slice(0, 60).map((t) => (
                <tr key={`${t.out}-${t.in}`}>
                  <td className="fin2-period">{t.date}</td>
                  <td><b>{t.from || "main"}</b><div className="muted small">{byRow.get(t.out)?.merchant}</div></td>
                  <td><b>{t.to || "main"}</b><div className="muted small">{byRow.get(t.in)?.merchant}</div><div className="muted small fin2-period">{byRow.get(t.in)?.date}</div></td>
                  <td className="num">{money(t.amount, kit.currency)}{!t.sure && <div className="muted small">same amount</div>}<div><button type="button" className="link-btn small fin2-nowrap" onClick={() => notTransfer(t.out, t.in)}>Not a transfer</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : accounts.length > 1 ? (
        <p className="muted small">No transfers found between these accounts.</p>
      ) : null}
    </section>
  );
}

// ---- 2 receipts -------------------------------------------------------------------------------------------------

export function Receipts({ r, ex }: { r: Result; ex: Finance }) {
  const kit = ex.kit;
  const receipts = kit.receipts ?? [];
  const photos = useReceiptPhotos((s) => s.photos);
  const [busy, setBusy] = useState("");
  const ended = sessionEnded(ex);
  const matches = useMemo(() => matchReceipts(receipts, kit.txns), [receipts, kit.txns]);
  const byRow = useMemo(() => new Map(kit.txns.map((t) => [t.row, t])), [kit.txns]);
  const matched = useMemo(() => new Set(matches.map((m) => m.row).filter((x): x is number => x !== null)), [matches]);
  const missing = useMemo(() => missingReceipts(kit.txns, matched), [kit.txns, matched]);
  const read = async (files: File[]) => {
    if (ended) return actions.toast(ENDED);
    const room = FIN2.receiptsMax - receipts.length;
    if (room <= 0) return actions.toast(`Up to ${FIN2.receiptsMax} receipts in one kit.`);
    const list = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name)).slice(0, room);
    if (!list.length) return actions.toast("Pick photos of receipts (JPG, PNG or WebP).");
    try {
      for (let i = 0; i < list.length; i += FIN2.receiptsPerRead) {
        const part = list.slice(i, i + FIN2.receiptsPerRead);
        setBusy(`Tomas is reading ${i + part.length} of ${list.length}…`);
        const images = await Promise.all(part.map((f) => shrinkReceipt(f)));
        const res = await api.financeReceipts({ token: ex.token!, currency: kit.currency, images });
        const got: Receipt[] = res.receipts.map((x, k) => ({ ...x, id: `${Date.now().toString(36)}${i + k}${Math.random().toString(36).slice(2, 6)}`, name: part[k].name.slice(0, 80) }));
        got.forEach((g, k) => keepReceiptPhoto(g.id, images[k]));
        saveKit(r.id, (k) => ({ receipts: [...(k.receipts ?? []), ...got] }));
        actions.log(`Tomas read ${got.filter((g) => g.ok).length} of ${got.length} receipts and matched them to your bank lines.`, "tomas");
      }
    } catch (e) {
      actions.toast(errText(e));
    } finally {
      setBusy("");
    }
  };
  const edit = (id: string, p: Partial<Receipt>) =>
    saveKit(r.id, (k) => ({ receipts: (k.receipts ?? []).map((x) => (x.id === id ? { ...x, ...p, ok: (p.total ?? x.total) > 0 } : x)) }));
  const remove = (id: string) => saveKit(r.id, (k) => ({ receipts: (k.receipts ?? []).filter((x) => x.id !== id) }));
  return (
    <section>
      <p className="small">
        Add photos of your receipts. Tomas reads the date, the shop and the total; code then finds the bank line each one belongs to (the same amount within 5 days, or a tip or a late posting from the same shop). The photos are sent to be read and aren't kept: they stay in this tab for the accountant pack. Up to {FIN2.receiptsPerRead} photos at a time; reading them is part of the kit while its session lasts.
      </p>
      <div className="result-actions">
        <label className={`btn small primary ${busy || ended ? "disabled" : ""}`}>
          {busy || "Add receipt photos"}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={!!busy || ended} onChange={(e) => void read([...(e.target.files ?? [])]).finally(() => (e.target.value = ""))} />
        </label>
        {receipts.length > 0 && <span className="muted small">{matched.size} of {receipts.length} matched to a bank line.</span>}
      </div>
      {ended && <p className="muted small">{ENDED}</p>}
      {receipts.length > 0 && (
        <ul className="fin2-receipts">
          {receipts.map((x, i) => {
            const m = matches[i], t = m?.row != null ? byRow.get(m.row) : undefined;
            return (
              <li key={x.id} className={!x.ok ? "bad" : t ? "" : "warn"}>
                {photos[x.id] ? <img className="fin2-thumb" src={photos[x.id]} alt={`Receipt ${x.name}`} /> : <span className="fin2-thumb none" title="The photo stays only in the tab it was added in">photo</span>}
                <div className="fin2-rc">
                  <div className="fin2-rc-fields">
                    <input type="date" value={x.date} aria-label="Receipt date" onChange={(e) => edit(x.id, { date: e.target.value })} />
                    <input value={x.merchant} aria-label="Shop" placeholder="Shop" maxLength={60} onChange={(e) => edit(x.id, { merchant: e.target.value })} />
                    <input type="number" min={0} step={0.01} value={x.total || ""} aria-label="Total" placeholder="Total" onChange={(e) => edit(x.id, { total: Math.max(0, Math.round((+e.target.value || 0) * 100) / 100) })} />
                  </div>
                  {!x.ok ? <span className="neg small">Couldn't read it: type the total</span> : t ? (
                    <span className="small"><span className={`fin2-chip ${m.how === "exact" ? "paid" : "viewed"}`}>{m.how}</span> {t.date} · {t.merchant} · {money(t.amount, kit.currency)}{t.account ? ` · ${t.account}` : ""}</span>
                  ) : <span className="neg small">No bank line matches</span>}
                </div>
                <button type="button" className="icon-btn" aria-label={`Remove ${x.name}`} onClick={() => remove(x.id)}>×</button>
              </li>
            );
          })}
        </ul>
      )}
      <h4>Costs without a receipt</h4>
      {missing.length ? (
        <>
          <p className="small">{missing.length} expense{missing.length === 1 ? "" : "s"} of {money(FIN2.noReceiptOver, kit.currency, false)} or more with no receipt yet ({money(-missing.reduce((s, t) => s + t.amount, 0), kit.currency)} in all). Transfers, refunds, taxes, payroll and bank fees are left out.</p>
          <table className="fin-table">
            <tbody>{missing.slice(0, 15).map((t) => <tr key={t.row}><td className="fin2-period">{t.date}</td><td>{t.merchant}<div className="muted small">{t.category}{t.account ? ` · ${t.account}` : ""}</div></td><td className="num">{money(t.amount, kit.currency)}</td></tr>)}</tbody>
          </table>
          {missing.length > 15 && <p className="muted small">And {missing.length - 15} more in the accountant pack (missing-receipts.csv).</p>}
        </>
      ) : <p className="muted small">Every expense of {money(FIN2.noReceiptOver, kit.currency, false)} or more has a receipt.</p>}
    </section>
  );
}

// ---- 5 month close ------------------------------------------------------------------------------------------------

/** The last month the file covers in full (or the last one, when there's only one). */
function defaultMonth(b: Books): string {
  const ms = b.months.map((m) => m.month);
  if (ms.length < 2) return ms[0] ?? "";
  const last = ms[ms.length - 1];
  const end = new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7), 0)).toISOString().slice(0, 10);
  return b.last >= end ? last : ms[ms.length - 2];
}

export function MonthCloseTab({ r, ex, books }: { r: Result; ex: Finance; books: Books }) {
  const kit = ex.kit;
  const months = books.months.map((m) => m.month);
  const [month, setMonth] = useState(() => defaultMonth(books));
  const [busy, setBusy] = useState(false);
  const [day, setDay] = useState(2);
  const ended = sessionEnded(ex);
  const matched = useMemo(() => new Set(matchReceipts(kit.receipts ?? [], kit.txns).map((m) => m.row).filter((x): x is number => x !== null)), [kit.receipts, kit.txns]);
  const c = useMemo(() => monthClose(books, month, { matched, invoices: kit.invoices, transfers: transfersOf(kit.txns) }), [books, month, matched, kit.invoices, kit.txns]);
  const saved = (kit.closes ?? []).find((x) => x.month === month);
  const read = saved?.read ?? "";
  const ask = async () => {
    if (ended) return actions.toast(ENDED);
    setBusy(true);
    try {
      const lead = kit.sections.find((s) => s.role === "lead")?.markdown ?? "";
      const res = await api.financeClose({ token: ex.token!, business: kit.business.slice(0, 200), figures: closeFacts(c, kit.currency), brief: lead.slice(0, 6000) });
      const md = closeMarkdown(c, kit.currency, res.markdown);
      saveKit(r.id, (k) => ({ closes: [{ month, markdown: md, read: res.markdown, at: Date.now() }, ...(k.closes ?? []).filter((x) => x.month !== month)].slice(0, 12) }));
      actions.log(`Evelyn closed ${month} with you: what changed, what to check before closing, and the number to watch.`, "evelyn");
    } catch (e) {
      actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  if (!month) return <p className="muted small">No months in the file.</p>;
  const pct = (now: number, was?: number) => (was === undefined ? "" : `${now - was >= 0 ? "+" : "-"}${money(Math.abs(now - was), kit.currency, false)}`);
  return (
    <section>
      <div className="fin-bar">
        <label className="small">Month <select value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <option key={m}>{m}</option>)}</select></label>
        <span className="muted small">Compared with the month before, by code. Receipts, transfers and invoices count too.</span>
      </div>
      <div className="fin-kpis">
        <div><span>Income</span><b>{money(c.now.income, kit.currency, false)}</b><i className="small">{pct(c.now.income, c.before?.income)}</i></div>
        <div><span>Expenses</span><b>{money(c.now.expenses, kit.currency, false)}</b><i className="small">{pct(c.now.expenses, c.before?.expenses)}</i></div>
        <div><span>Net</span><b className={c.now.net < 0 ? "neg" : "pos"}>{money(c.now.net, kit.currency, false)}</b><i className="small">{pct(c.now.net, c.before?.net)}</i></div>
        <div><span>Receipts missing</span><b className={c.receipts.missing.length ? "neg" : "pos"}>{c.receipts.missing.length}</b></div>
      </div>
      <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(closeMarkdown(c, kit.currency, read).replace(/^## .*\n/, "")) }} />
      <div className="result-actions">
        <button type="button" className="btn small primary" disabled={busy || ended} onClick={() => void ask()}>{busy ? "Evelyn is reading the month…" : read ? "Ask Evelyn again" : "Ask Evelyn to close the month"}</button>
        <button type="button" className="btn small" onClick={() => downloadBlob(closePdf(kit.business, c, kit.currency, read), `${slugOf(kit.business)}-close-${month}.pdf`)}>Month close (PDF)</button>
      </div>
      {ended && !read && <p className="muted small">{ENDED}</p>}
      <div className="fin-bar fin2-monthly">
        <span className="small">Close every month: a reminder on day</span>
        <select value={day} onChange={(e) => setDay(+e.target.value)} aria-label="Day of the month">{Array.from({ length: 28 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select>
        <button type="button" className="btn small ghost" onClick={() => downloadBlob(new Blob([monthlyCloseIcs(day, location.origin, today())], { type: "text/calendar" }), "month-close-reminder.ics")}>Monthly reminder (.ics)</button>
      </div>
    </section>
  );
}

// ---- 3 the accountant pack -------------------------------------------------------------------------------------------

export function Pack({ ex }: { ex: Finance }) {
  const kit = ex.kit;
  const [f, setF] = useState<DateFormat>(["USD", "CAD"].includes(kit.currency) ? "mdy" : "dmy");
  const [busy, setBusy] = useState(false);
  const qb = useMemo(() => quickbooksCsv(kit.txns, f), [kit.txns, f]);
  const xe = useMemo(() => xeroCsv(kit.txns, f), [kit.txns, f]);
  const checks = useMemo(() => [{ name: "QuickBooks", file: "quickbooks-import.csv", text: qb, res: checkImportCsv("quickbooks", qb, f) }, { name: "Xero", file: "xero-import.csv", text: xe, res: checkImportCsv("xero", xe, f) }], [qb, xe, f]);
  const receipts = kit.receipts ?? [];
  const download = async () => {
    setBusy(true);
    try {
      const out = await accountantPack(kit, f);
      downloadBlob(out.blob, out.name);
      actions.log(`Evelyn packed the books for your accountant: ${out.files.length} files.`, "evelyn");
    } catch (e) {
      actions.toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const missingPhotos = receipts.filter((x) => !useReceiptPhotos.getState().photos[x.id]).length;
  return (
    <section>
      <p className="small">Everything your accountant asks for at the month's or year's end, in one ZIP: the ledger, profit and loss, receipts, the tax checklist, and import files for QuickBooks Online and Xero.</p>
      <div className="fin-bar">
        <label className="small">Dates <select value={f} onChange={(e) => setF(e.target.value as DateFormat)}><option value="mdy">MM/DD/YYYY (US, Canada)</option><option value="dmy">DD/MM/YYYY (UK, Europe, Australia)</option></select></label>
        <span className="muted small">Match your QuickBooks or Xero company's region.</span>
      </div>
      {checks.map((c) => (
        <div key={c.name} className="fin2-check">
          <div className="fin-bar">
            <b>{c.name}</b>
            <span className={`fin2-chip ${c.res.ok ? "paid" : "late"}`}>{c.res.ok ? "ready to import" : "needs a fix"}</span>
            <button type="button" className="btn small ghost" onClick={() => downloadBlob(new Blob([c.text], { type: "text/csv;charset=utf-8" }), c.file)}>{c.file}</button>
          </div>
          <ul className="fin2-checks">{c.res.checks.map((x) => <li key={x.label} className={x.ok ? "ok" : "no"}><b>{x.ok ? "✓" : "✗"} {x.label}</b> <span className="muted small">{x.detail}</span></li>)}</ul>
        </div>
      ))}
      <ul className="small fin2-contents">
        <li>ledger.csv and books.xlsx: {kit.txns.length} transactions{kit.accounts?.length ? ` from ${kit.accounts.length} accounts` : ""}</li>
        <li>profit-and-loss.csv and .pdf</li>
        <li>{receipts.length ? `receipts.csv and ${receipts.length - missingPhotos} receipt photos${missingPhotos ? ` (${missingPhotos} photos were added in another tab and aren't here)` : ""}` : "no receipts yet (add them under Receipts)"}</li>
        <li>missing-receipts.csv, transfers.csv{kit.invoices?.length ? ", invoices.csv" : ""}</li>
        <li>tax-checklist.md{kit.closes?.length ? ` and ${Math.min(3, kit.closes.length)} month close${kit.closes.length > 1 ? "s" : ""}` : ""}, and a README for your accountant</li>
      </ul>
      <button type="button" className="btn small primary" disabled={busy || !checks.every((c) => c.res.ok)} onClick={() => void download()}>{busy ? "Packing…" : "Download the accountant pack (.zip)"}</button>
    </section>
  );
}

