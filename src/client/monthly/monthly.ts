// Your month, in the browser: a plan pairs a finance kit and a data kit for one business. Once a month ends, the
// month's bank export and sales file are added to those kits here (only what comes after what they already hold),
// then Evelyn closes the month and Oona makes the monthly report again (services.docs.monthly). When the office
// opens on or after the 1st and a plan has a month waiting, a note says so.
import { create } from "zustand";
import { compareLast, readTable, runQuery } from "../../shared/datadesk";
import { readTransactions } from "../../shared/finance";
import { relinkTransfers } from "../../shared/financeplus";
import { appendRows, appendTxns, coverage, MONTHLY, monthLabel, monthWaiting, stretchName, type AppendReport } from "../../shared/monthly";
import { readAttachment } from "../docs/attach";
import { myWork } from "../mywork/mywork";
import { notify } from "../notices";
import { services } from "../services";
import { actions, useStore } from "../store";

export interface MonthlyPlan {
  id: string;
  business: string;
  financeId: string | null;
  dataId: string | null;
  /** the account the bank file goes to, when the finance kit has several ("" for the only one) */
  account: string;
  /** the months made, newest first */
  done: { month: string; resultId: string; at: number }[];
  createdAt: number;
}

const KEY = "agentfloor.monthly";
const load = (): MonthlyPlan[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]") as MonthlyPlan[];
    return Array.isArray(raw) ? raw.filter((p) => p && typeof p.id === "string" && typeof p.business === "string" && Array.isArray(p.done)) : [];
  } catch {
    return [];
  }
};
export const useMonthly = create<{ plans: MonthlyPlan[]; open: boolean; busy: string | null }>(() => ({ plans: load(), open: false, busy: null }));
function save(plans: MonthlyPlan[]) {
  useMonthly.setState({ plans });
  try {
    localStorage.setItem(KEY, JSON.stringify(plans.slice(0, MONTHLY.plans)));
  } catch {
    /* storage full: keeps working for this visit */
  }
}
const update = (id: string, fn: (p: MonthlyPlan) => MonthlyPlan) => save(useMonthly.getState().plans.map((p) => (p.id === id ? fn(p) : p)));
export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** How far each kit of a plan reaches into a month, read from the kits as they are now. */
export function planCoverage(p: MonthlyPlan, month: string) {
  const results = useStore.getState().results;
  const fin = results.find((x) => x.id === p.financeId)?.extra;
  const dat = results.find((x) => x.id === p.dataId)?.extra;
  let bankLast: string | null = null, salesLast: string | null = null;
  if (fin?.kind === "finance") {
    const mine = p.account ? fin.kit.txns.filter((t) => t.account === p.account) : fin.kit.txns;
    bankLast = mine.reduce((m, t) => (t.date > m ? t.date : m), "") || null;
  }
  if (dat?.kind === "datadesk") salesLast = dat.kit.table.columns.find((c) => c.kind === "date")?.to ?? null;
  return { bank: fin?.kind === "finance" ? coverage(bankLast, month) : null, bankLast, sales: dat?.kind === "datadesk" ? coverage(salesLast, month) : null, salesLast };
}

async function sheetsOf(file: File) {
  const a = await readAttachment(file);
  if (a.kind !== "sheet") throw new Error(`${file.name} isn't a CSV or Excel file.`);
  return a.sheets;
}
const range = (r: AppendReport) => (r.from && r.to ? (r.from === r.to ? ` on ${r.from}` : `, ${r.from} to ${r.to}`) : "");

/** The plans' kits back in this tab from My work (only the newest results come back when the office opens). */
export async function bringKits(ids: (string | null)[]) {
  for (const id of ids) {
    if (!id || useStore.getState().results.some((r) => r.id === id)) continue;
    const r = await myWork.get(id);
    if (r) useStore.setState((st) => ({ results: [r, ...st.results.filter((x) => x.id !== id)].slice(0, 20) }));
  }
}

export const monthlyUi = {
  open: () => {
    useMonthly.setState({ open: true });
    void bringKits(useMonthly.getState().plans.flatMap((p) => [p.financeId, p.dataId]));
  },
  close: () => useMonthly.setState({ open: false }),

  /** a new plan, or changes to one */
  keep(p: Omit<MonthlyPlan, "id" | "done" | "createdAt"> & { id?: string }): string {
    const plans = useMonthly.getState().plans;
    const old = p.id ? plans.find((x) => x.id === p.id) : undefined;
    const plan: MonthlyPlan = { id: old?.id ?? `m${Date.now().toString(36)}`, business: p.business, financeId: p.financeId, dataId: p.dataId, account: p.account, done: old?.done ?? [], createdAt: old?.createdAt ?? Date.now() };
    save([plan, ...plans.filter((x) => x.id !== plan.id)]);
    return plan.id;
  },
  remove: (id: string) => save(useMonthly.getState().plans.filter((p) => p.id !== id)),

  /** Tomas adds the new bank export to the finance kit: only what comes after what the kit holds. */
  async addBank(planId: string, file: File): Promise<AppendReport | null> {
    const p = useMonthly.getState().plans.find((x) => x.id === planId);
    const cur = useStore.getState().results.find((x) => x.id === p?.financeId)?.extra;
    if (!p || cur?.kind !== "finance") return actions.toast("The finance kit for this isn't in this browser any more."), null;
    useMonthly.setState({ busy: "bank" });
    try {
      let read: ReturnType<typeof readTransactions> | null = null, err = "";
      for (const s of await sheetsOf(file)) {
        try {
          read = readTransactions(s.rows);
          break;
        } catch (e) {
          err = (e as Error).message;
        }
      }
      if (!read) return actions.toast(`${file.name}: ${err}`), null;
      const k = cur.kit;
      if (read.currency !== k.currency) return actions.toast(`${file.name} is in ${read.currency} and the kit is in ${k.currency}. Add a file in the same currency.`), null;
      const many = (k.accounts?.length ?? 0) > 1;
      const account = many ? p.account || k.accounts![0].name : undefined;
      const { txns, report } = appendTxns(k.txns, read.txns, account);
      if (!report.added) {
        actions.toast(`Nothing new in ${file.name}: every line is already in the kit (it ends on ${k.txns[k.txns.length - 1]?.date ?? "–"}).`);
        return report;
      }
      const linked = relinkTransfers(txns, k.teamCats, k.notPairs ?? []);
      const accounts = many ? k.accounts!.map((a) => (a.name === account ? { ...a, n: a.n + report.added, last: report.to ?? a.last, endBalance: read!.endBalance ?? a.endBalance, file: file.name } : a)) : k.accounts;
      const bal = accounts?.filter((x) => x.endBalance !== null) ?? [];
      const endBalance = many ? (bal.length ? Math.round(bal.reduce((s, x) => s + x.endBalance!, 0) * 100) / 100 : null) : read.endBalance ?? k.endBalance;
      const now = useStore.getState().results.find((x) => x.id === p.financeId)?.extra;
      if (now?.kind !== "finance") return null;
      actions.updateExtra(p.financeId!, { ...now, kit: { ...now.kit, business: stretchName(now.kit.business, report.to), txns: linked.txns, accounts, endBalance } });
      actions.log(`Tomas added ${report.added} transactions from ${file.name}${range(report)}${report.skipped ? `; ${report.skipped} were already in the kit` : ""}. Read in your browser.`, "tomas");
      return report;
    } catch (e) {
      actions.toast((e as Error).message);
      return null;
    } finally {
      useMonthly.setState({ busy: null });
    }
  },

  /** Dorian adds the new sales file to the data kit: the same columns, only what comes after what the kit holds. */
  async addSales(planId: string, file: File): Promise<(AppendReport & { missing: string[] }) | null> {
    const p = useMonthly.getState().plans.find((x) => x.id === planId);
    const cur = useStore.getState().results.find((x) => x.id === p?.dataId)?.extra;
    if (!p || cur?.kind !== "datadesk") return actions.toast("The data kit for this isn't in this browser any more."), null;
    useMonthly.setState({ busy: "sales" });
    try {
      const sheet = (await sheetsOf(file))[0];
      let read: ReturnType<typeof readTable>;
      try {
        read = readTable(sheet.rows, file.name);
      } catch {
        return actions.toast(`Data Desk couldn't read ${file.name}. Try saving it as CSV.`), null;
      }
      const out = appendRows(cur.kit.table, read.table);
      if ("error" in out) return actions.toast(out.error), null;
      if (!out.report.added) {
        actions.toast(`Nothing new in ${file.name}: every row is already in the kit.`);
        return out.report;
      }
      const now = useStore.getState().results.find((x) => x.id === p.dataId)?.extra;
      if (now?.kind !== "datadesk") return null;
      const table = out.table;
      // the kit's charts and its latest-period comparison are worked out again on the longer table
      const charts = now.kit.charts.map((c) => ({ ...c, answer: runQuery(table, c.query) })).filter((c) => !c.answer.error);
      actions.updateExtra(p.dataId!, { ...now, kit: { ...now.kit, name: stretchName(now.kit.name, out.report.to), table, charts, compare: compareLast(table) } });
      actions.log(`Dorian added ${out.report.added.toLocaleString("en-US")} rows from ${file.name}${range(out.report)}${out.report.skipped ? `; ${out.report.skipped} were already in the kit` : ""}${out.report.missing.length ? `. Not in the new file: ${out.report.missing.join(", ")}` : ""}. Read in your browser.`, "dorian");
      return out.report;
    } catch (e) {
      actions.toast((e as Error).message);
      return null;
    } finally {
      useMonthly.setState({ busy: null });
    }
  },

  /** Evelyn closes the month and Oona makes the report again; the result goes on the plan. */
  async make(planId: string, month: string) {
    const p = useMonthly.getState().plans.find((x) => x.id === planId);
    if (!p || !services.docs) return;
    useMonthly.setState({ busy: "make", open: false });
    try {
      await bringKits([p.financeId, p.dataId]);
      const id = await services.docs.monthly({ business: p.business, month, financeId: p.financeId, dataId: p.dataId });
      if (id) update(planId, (x) => ({ ...x, done: [{ month, resultId: id, at: Date.now() }, ...x.done.filter((d) => d.month !== month)].slice(0, MONTHLY.keep) }));
    } finally {
      useMonthly.setState({ busy: null });
    }
  },

  /** On opening the office: a note for each plan with a month waiting (once a day per month). */
  checkOnOpen() {
    const today = todayStr();
    for (const p of useMonthly.getState().plans) {
      const last = p.done[0]?.month ?? null;
      const m = monthWaiting(last, today);
      // a plan made this month starts with the month before already behind it, unless it was never closed
      if (!m || (!last && p.createdAt > Date.parse(`${today.slice(0, 7)}-01T00:00:00`))) continue;
      const seen = `agentfloor.monthly.seen.${p.id}.${m}`;
      try {
        if (localStorage.getItem(seen) === today) continue;
        localStorage.setItem(seen, today);
      } catch {
        /* private mode: show it anyway */
      }
      notify({ title: `Your ${monthLabel(m).split(" ")[0]} is ready to close`, body: `${p.business}: add ${monthLabel(m)}'s bank file and sales file under Your month, and Evelyn and Oona do the rest.`, onOpen: () => monthlyUi.open() });
    }
  },
};
if (import.meta.env.DEV) (window as unknown as { __monthlyUi?: typeof monthlyUi }).__monthlyUi = monthlyUi;
