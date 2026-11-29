// Your account in the browser: sign in (wallet or email link), and keep results, projects and
// published pages in sync across devices. Results the team made on a schedule arrive here too.
import { create } from "zustand";
import { ACCOUNT_LIMITS, type Account, type Schedule, type SyncItem } from "../../shared/account";
import { accountToken, api, ApiFailure, setAccountToken } from "../api";
import { signWithWallet } from "../holder/holder";
import { notify } from "../notices";
import { useProjects, type Project } from "../projects/projects";
import { usePages, type MyPage } from "../pages/pages";
import { actions, useStore, type Result } from "../store";

interface AccountState {
  account: Account | null;
  open: boolean;
  busy: "" | "wallet" | "email" | "sync" | "verify";
  error: string;
  emailSent: string | null;
  emailAvailable: boolean | null;
  syncedAt: number | null;
  schedules: Schedule[];
}

export const useAccount = create<AccountState>(() => ({ account: null, open: false, busy: "", error: "", emailSent: null, emailAvailable: null, syncedAt: null, schedules: [] }));

const SINCE_KEY = "agentfloor.account.since";
const since = () => Number(localStorage.getItem(SINCE_KEY) || 0) || 0;
const setSince = (t: number) => localStorage.setItem(SINCE_KEY, String(t));

/** A short fingerprint of what was last sent, per item, so only changes go up. */
const sent = new Map<string, number>();
const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i += Math.max(1, Math.floor(s.length / 4000))) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h ^ s.length) >>> 0;
};

/** A result as JSON for the account: files and spreadsheets (blobs) stay on this device. */
export function packResult(r: Result): string {
  const ex = r.extra;
  const keep = ex && ex.kind !== "workbook" && ex.kind !== "files" && ex.kind !== "analysis" ? ex : undefined;
  let s = JSON.stringify({ ...r, extra: keep });
  if (s.length > ACCOUNT_LIMITS.maxItem) s = JSON.stringify({ ...r, extra: undefined });
  if (s.length > ACCOUNT_LIMITS.maxItem) s = JSON.stringify({ ...r, extra: undefined, markdown: r.markdown.slice(0, ACCOUNT_LIMITS.maxItem - 4000) });
  return s;
}

let pushTimer = 0;
let pollTimer = 0;
let unsub: (() => void)[] = [];

function changedItems(): SyncItem[] {
  const out: SyncItem[] = [];
  const add = (kind: SyncItem["kind"], id: string, data: string) => {
    const k = `${kind}:${id}`, h = hash(data);
    if (sent.get(k) === h) return;
    sent.set(k, h);
    out.push({ kind, id, updatedAt: Date.now(), data });
  };
  for (const r of useStore.getState().results) if (!r.sharedBy) add("result", r.id, packResult(r));
  for (const p of useProjects.getState().projects) add("project", p.id, JSON.stringify(p));
  for (const p of usePages.getState().mine) add("page", p.slug, JSON.stringify(p));
  return out;
}

async function push() {
  if (!useAccount.getState().account) return;
  const items = changedItems();
  // send in parcels of about 2 MB
  let parcel: SyncItem[] = [], size = 0;
  const flush = async () => {
    if (!parcel.length) return;
    const p = parcel;
    parcel = [];
    size = 0;
    try {
      await api.syncPush(p);
    } catch {
      for (const it of p) sent.delete(`${it.kind}:${it.id}`); // try again next time
    }
  };
  for (const it of items) {
    if (size + (it.data?.length ?? 0) > 2_000_000 || parcel.length >= 40) await flush();
    parcel.push(it);
    size += it.data?.length ?? 0;
  }
  await flush();
  useAccount.setState({ syncedAt: Date.now() });
}
const schedulePush = () => {
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => void push(), 2500);
};

/** Bring down what changed on other devices (and what the team did on a schedule). */
async function pull() {
  if (!useAccount.getState().account) return;
  let from = since(), more = true, guard = 0;
  const fresh: Result[] = [];
  while (more && guard++ < 20) {
    const r = await api.syncPull(from);
    more = r.more;
    for (const it of r.items) {
      from = Math.max(from, it.updatedAt);
      const k = `${it.kind}:${it.id}`;
      if (it.deleted || !it.data) continue;
      sent.set(k, hash(it.data));
      try {
        if (it.kind === "result") {
          const res = JSON.parse(it.data) as Result & { scheduled?: unknown };
          const have = useStore.getState().results.some((x) => x.id === res.id);
          if (!have) fresh.push(res);
          else useStore.setState((s) => ({ results: s.results.map((x) => (x.id === res.id ? { ...x, ...res, extra: res.extra ?? x.extra } : x)) }));
        } else if (it.kind === "project") {
          const p = JSON.parse(it.data) as Project;
          const list = useProjects.getState().projects.filter((x) => x.id !== p.id);
          const projects = [p, ...list].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
          useProjects.setState({ projects });
          localStorage.setItem("agentfloor.projects", JSON.stringify(projects));
        } else if (it.kind === "page") {
          const p = JSON.parse(it.data) as MyPage;
          if (p.expiresAt < Date.now() / 1000) continue;
          const mine = [p, ...usePages.getState().mine.filter((x) => x.slug !== p.slug)];
          usePages.setState({ mine });
          localStorage.setItem("agentfloor.pages", JSON.stringify(mine.slice(0, 100)));
        }
      } catch {
        // a damaged item: skip it
      }
    }
  }
  setSince(from);
  if (fresh.length) {
    const results = [...useStore.getState().results, ...fresh].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
    useStore.setState({ results });
    const scheduled = fresh.filter((r) => (r as Result & { scheduled?: unknown }).scheduled);
    if (scheduled.length) {
      notify({ title: scheduled.length > 1 ? `${scheduled.length} results from your schedules` : "Your scheduled work is ready", body: scheduled[0].title, resultId: scheduled[0].id });
      actions.toast(scheduled.length > 1 ? `While you were away, the team finished ${scheduled.length} scheduled tasks.` : `While you were away: ${scheduled[0].title}`);
    }
  }
  useAccount.setState({ syncedAt: Date.now() });
}

function startSync() {
  stopSync();
  unsub = [useStore.subscribe((s, p) => s.results !== p.results && schedulePush()), useProjects.subscribe((s, p) => s.projects !== p.projects && schedulePush()), usePages.subscribe((s, p) => s.mine !== p.mine && schedulePush())];
  const tick = () => void pull().then(() => push()).catch(() => {});
  tick();
  pollTimer = window.setInterval(tick, 3 * 60_000);
  addEventListener("focus", onFocus);
}
function stopSync() {
  for (const u of unsub) u();
  unsub = [];
  window.clearInterval(pollTimer);
  removeEventListener("focus", onFocus);
}
let lastFocus = 0;
function onFocus() {
  if (Date.now() - lastFocus < 30_000) return;
  lastFocus = Date.now();
  void pull().catch(() => {});
}

function signedIn(token: string, account: Account) {
  setAccountToken(token);
  localStorage.removeItem(SINCE_KEY);
  sent.clear();
  useAccount.setState({ account, busy: "", error: "", emailSent: null });
  startSync();
  void accountUi.loadSchedules();
  actions.toast(`Signed in${account.email ? ` as ${account.email}` : ""}. Your work now follows you to any device.`);
}

export const accountUi = {
  open: () => {
    useAccount.setState({ open: true, error: "" });
    if (useAccount.getState().emailAvailable === null) void api.accountEmailAvailable().then((r) => useAccount.setState({ emailAvailable: r.available })).catch(() => useAccount.setState({ emailAvailable: false }));
    if (useAccount.getState().account) void accountUi.loadSchedules();
  },
  close: () => useAccount.setState({ open: false }),

  async wallet() {
    useAccount.setState({ busy: "wallet", error: "" });
    try {
      const v = useStore.getState().visitorId;
      const signed = await signWithWallet(async () => (await api.accountWalletNonce(v)).message);
      const r = await api.accountWalletVerify({ visitorId: v, message: signed.message, signature: signed.signature });
      signedIn(r.token, r.account);
    } catch (err) {
      const e = err as { code?: number; message?: string };
      const msg = e.code === 4001 || /reject|cancel|closed|exited/i.test(e.message || "") ? "You cancelled in your wallet. Nothing was signed." : err instanceof ApiFailure ? err.message : e.message || "That didn't work. Please try again.";
      useAccount.setState({ busy: "", error: msg });
    }
  },

  async email(email: string) {
    useAccount.setState({ busy: "email", error: "" });
    try {
      await api.accountEmail({ visitorId: useStore.getState().visitorId, email });
      useAccount.setState({ busy: "", emailSent: email });
    } catch (err) {
      useAccount.setState({ busy: "", error: err instanceof ApiFailure ? err.message : "The email didn't go out. Please try again." });
    }
  },

  /** The link from the email (?signin=…). */
  async verifyLink(token: string) {
    useAccount.setState({ busy: "verify", open: true });
    try {
      const r = await api.accountEmailVerify(token);
      signedIn(r.token, r.account);
    } catch (err) {
      useAccount.setState({ busy: "", error: err instanceof ApiFailure ? err.message : "That link didn't work. Ask for a new one." });
    }
  },

  async signOut() {
    try {
      await api.accountSignOut();
    } catch {
      /* signed out here anyway */
    }
    stopSync();
    setAccountToken(null);
    localStorage.removeItem(SINCE_KEY);
    useAccount.setState({ account: null, schedules: [], syncedAt: null });
    actions.toast("Signed out. Your work stays in your account.");
  },

  async deleteAccount() {
    try {
      await api.accountDelete();
    } catch (err) {
      useAccount.setState({ error: err instanceof ApiFailure ? err.message : "That didn't work. Please try again." });
      return;
    }
    stopSync();
    setAccountToken(null);
    useAccount.setState({ account: null, schedules: [], syncedAt: null, open: false });
    actions.toast("Your account and everything in it was deleted.");
  },

  syncNow: () => void pull().then(() => push()),

  async loadSchedules() {
    try {
      useAccount.setState({ schedules: (await api.schedules()).schedules });
    } catch {
      /* not signed in */
    }
  },
  async saveSchedule(s: Record<string, unknown>) {
    try {
      useAccount.setState({ schedules: (await api.scheduleSave(s)).schedules, error: "" });
      return true;
    } catch (err) {
      useAccount.setState({ error: err instanceof ApiFailure ? err.message : "That didn't save. Please try again." });
      return false;
    }
  },
  async deleteSchedule(id: string) {
    await api.scheduleDelete(id).catch(() => {});
    await accountUi.loadSchedules();
  },
  async runSchedule(id: string) {
    try {
      actions.toast("The team is on it. The result arrives in a moment.");
      await api.scheduleRun(id);
      await pull();
      await accountUi.loadSchedules();
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "It didn't run. Please try again.");
      await accountUi.loadSchedules();
    }
  },
};

/** On start: a sign-in link in the address, or a saved session. */
export function startAccount() {
  const u = new URL(location.href);
  const link = u.searchParams.get("signin");
  if (link) {
    u.searchParams.delete("signin");
    history.replaceState(null, "", u.toString());
    if (/^[0-9a-f]{48}$/.test(link)) void accountUi.verifyLink(link);
    return;
  }
  if (!accountToken()) return;
  void api
    .accountMe()
    .then((r) => {
      useAccount.setState({ account: r.account });
      startSync();
    })
    .catch((err) => {
      if (err instanceof ApiFailure && err.code === "token") setAccountToken(null);
    });
}
