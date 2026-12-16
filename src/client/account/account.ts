// Your account in the browser: sign in (wallet or email link), and keep results, projects and
// published pages in sync across devices. Results the team made on a schedule arrive here too.
import { convs, useConversations, type Conversation } from "../chatapp/conversations";
import { create } from "zustand";
import { ACCOUNT_LIMITS, type Account, type Schedule, type SyncItem } from "../../shared/account";
import { accountToken, api, ApiFailure, setAccountToken } from "../api";
import { holderUi, signWithWallet } from "../holder/holder";
import { notify } from "../notices";
import { useProjects, type Project } from "../projects/projects";
import { usePages, type MyPage } from "../pages/pages";
import { actions, useStore, type Result } from "../store";
import { read, walk } from "../files/fs";

interface AccountState {
  account: Account | null;
  open: boolean;
  busy: "" | "wallet" | "email" | "sync" | "verify" | "link" | "addEmail";
  /** a link to open in a wallet app's browser, waiting for the wallet to sign there */
  walletLink: { url: string; expiresAt: number } | null;
  /** this browser was opened from such a link (?linkwallet=…): the account it links to */
  linkingFor: { code: string; email: string | null; hasWallet: boolean; done?: string } | null;
  /** an email waiting for its "add this email" link to be opened */
  emailAdding: string | null;
  /** A sign-in link that was opened here, waiting for "Sign in as …?" */
  pendingLink: { token: string; email: string; sameBrowser: boolean } | null;
  error: string;
  emailSent: string | null;
  emailAvailable: boolean | null;
  syncedAt: number | null;
  schedules: Schedule[];
}

export const useAccount = create<AccountState>(() => ({ account: null, open: false, busy: "", error: "", pendingLink: null, emailSent: null, emailAvailable: null, syncedAt: null, schedules: [], walletLink: null, linkingFor: null, emailAdding: null }));

const SINCE_KEY = "agentfloor.account.since";
const since = () => Number(localStorage.getItem(SINCE_KEY) || 0) || 0;
const setSince = (t: number) => localStorage.setItem(SINCE_KEY, String(t));

/**
 * Work that was already in this browser when someone signed in with a link asked for elsewhere. It stays
 * here and is never sent: otherwise a link from a stranger would copy your work into their account.
 */
const LOCAL_ONLY_KEY = "agentfloor.account.localOnly";
let localOnly = new Set<string>(
  (() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(LOCAL_ONLY_KEY) || "[]");
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return []; // a damaged value never stops the account from loading
    }
  })(),
);
function keepLocal(keys: string[] | null) {
  localOnly = new Set(keys ?? []);
  if (keys) localStorage.setItem(LOCAL_ONLY_KEY, JSON.stringify(keys));
  else localStorage.removeItem(LOCAL_ONLY_KEY);
}
function localKeys(): string[] {
  return [
    ...useStore.getState().results.map((r) => `result:${r.id}`),
    ...useProjects.getState().projects.map((p) => `project:${p.id}`),
    ...usePages.getState().mine.map((p) => `page:${p.slug}`),
    ...useConversations.getState().list.map((c) => `chat:${c.id}`),
  ];
}

/** A short fingerprint of what was last sent, per item, so only changes go up. */
const sent = new Map<string, number>();
const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i += Math.max(1, Math.floor(s.length / 4000))) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h ^ s.length) >>> 0;
};

/** Kinds whose extra never goes to the account: blobs, the Finance Desk's transactions and Data Desk's rows (their docs
 *  promise they stay in this browser). */
const LOCAL_ONLY = new Set(["workbook", "files", "analysis", "finance", "datadesk", "yearend", "monthly"]);

/** A result as JSON for the account: files, spreadsheets and bank transactions stay on this device. */
export function packResult(r: Result): string {
  const ex = r.extra;
  // an event kit's guest list from Data Desk (emails) stays in this browser too
  const keep = ex && !LOCAL_ONLY.has(ex.kind) ? (ex.kind === "events" && ex.kit.invitees ? { ...ex, kit: { ...ex.kit, invitees: undefined } } : ex) : undefined;
  let s = JSON.stringify({ ...r, extra: keep });
  if (s.length > ACCOUNT_LIMITS.maxItem) s = JSON.stringify({ ...r, extra: undefined });
  if (s.length > ACCOUNT_LIMITS.maxItem) s = JSON.stringify({ ...r, extra: undefined, markdown: r.markdown.slice(0, ACCOUNT_LIMITS.maxItem - 4000) });
  return s;
}

/** What came from the account, keeping what never goes there (an event kit's guest list) from this browser. */
function mergeExtra(remote: Result["extra"], local: Result["extra"]): Result["extra"] {
  if (!remote) return local;
  if (remote.kind === "events" && local?.kind === "events" && local.kit.invitees && !remote.kit.invitees) return { ...remote, kit: { ...remote.kit, invitees: local.kit.invitees } };
  return remote;
}

let pushTimer = 0;
let pollTimer = 0;
let unsub: (() => void)[] = [];

function changedItems(): SyncItem[] {
  const out: SyncItem[] = [];
  const add = (kind: SyncItem["kind"], id: string, data: string) => {
    const k = `${kind}:${id}`, h = hash(data);
    if (localOnly.has(k) || sent.get(k) === h) return;
    sent.set(k, h);
    out.push({ kind, id, updatedAt: Date.now(), data });
  };
  for (const r of useStore.getState().results) if (!r.sharedBy) add("result", r.id, packResult(r));
  for (const p of useProjects.getState().projects) add("project", p.id, JSON.stringify(p));
  for (const p of usePages.getState().mine) add("page", p.slug, JSON.stringify(p));
  for (const c of useConversations.getState().list) add("chat", c.id, JSON.stringify(c));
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
          else useStore.setState((s) => ({ results: s.results.map((x) => (x.id === res.id ? { ...x, ...res, extra: mergeExtra(res.extra, x.extra) } : x)) }));
        } else if (it.kind === "project") {
          const p = JSON.parse(it.data) as Project;
          const list = useProjects.getState().projects.filter((x) => x.id !== p.id);
          const projects = [p, ...list].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
          useProjects.setState({ projects });
          localStorage.setItem("agentfloor.projects", JSON.stringify(projects));
        } else if (it.kind === "chat") {
          convs.merge([JSON.parse(it.data) as Conversation]);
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
  unsub = [useStore.subscribe((s, p) => s.results !== p.results && schedulePush()), useProjects.subscribe((s, p) => s.projects !== p.projects && schedulePush()), usePages.subscribe((s, p) => s.mine !== p.mine && schedulePush()), useConversations.subscribe((s, p) => s.list !== p.list && schedulePush())];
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

/**
 * The first time an account is used on this device: results from before (they live in Files →
 * Results once the tab is closed) go up too, so the account starts with your recent work.
 */
async function importFromFiles(accountId: string) {
  const KEY = `agentfloor.account.imported.${accountId}`;
  if (localStorage.getItem(KEY)) return;
  localStorage.setItem(KEY, "1");
  try {
    const cutoff = Date.now() - 30 * 86400_000;
    // what this tab, the account (pulled just before) or another open tab already has
    await pull().catch(() => {});
    const inMemory = new Set(useStore.getState().results.map((r) => r.savedPath).filter(Boolean));
    const files = (await walk("/Results", 600))
      .filter((f) => /\/Results\/(Reports|Documents|Analyses)\/[^/]+\.md$|\/Results\/Minutes\/[^/]+\/Minutes\.md$/.test(f.path))
      .filter((f) => (f.updatedAt ?? 0) > cutoff && !inMemory.has(f.path) && (f.size ?? 0) < ACCOUNT_LIMITS.maxItem - 4000)
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .slice(0, 20);
    const items: SyncItem[] = [];
    for (const f of files) {
      const markdown = await (await read(f.path)).text();
      const name = f.path.endsWith("/Minutes.md") ? f.path.split("/").slice(-2)[0] : f.name.replace(/\.md$/, "");
      const title = name.replace(/^\d{4}-\d{2}-\d{2} /, "") || "Result";
      const id = `file-${hash(f.path).toString(36)}`;
      const r: Result = { id, title, markdown, task: "", createdAt: f.updatedAt ?? Date.now(), mode: "normal", savedPath: f.path };
      const data = JSON.stringify(r);
      sent.set(`result:${id}`, hash(data));
      items.push({ kind: "result", id, updatedAt: r.createdAt, data });
    }
    for (let i = 0; i < items.length; i += 10) await api.syncPush(items.slice(i, i + 10));
  } catch {
    localStorage.removeItem(KEY); // try again next time
  }
}

/**
 * @param fromHere false when the email link was asked for in another browser: then the work already in
 * this browser stays here, and only what's made from now on syncs.
 */
function signedIn(token: string, account: Account, fromHere = true) {
  setAccountToken(token);
  localStorage.removeItem(SINCE_KEY);
  sent.clear();
  if (fromHere) keepLocal(null);
  else {
    keepLocal(localKeys());
    localStorage.setItem(`agentfloor.account.imported.${account.id}`, "1"); // and no files from this device
  }
  useAccount.setState({ account, busy: "", error: "", pendingLink: null, emailSent: null });
  startSync();
  // a little later, so other open tabs have sent their results first
  window.setTimeout(() => void importFromFiles(account.id).then(() => pull().catch(() => {})), 10_000);
  void accountUi.loadSchedules();
  actions.toast(`Signed in${account.email ? ` as ${account.email}` : ""}. Your work now follows you to any device.`);
}

function walletError(err: unknown): string {
  const e = err as { code?: number; message?: string };
  return e.code === 4001 || /reject|cancel|closed|exited/i.test(e.message || "") ? "You cancelled in your wallet. Nothing was signed." : err instanceof ApiFailure ? err.message : e.message || "That didn't work. Please try again.";
}

/** Fetch the account again (a wallet or email was linked from elsewhere). */
async function refreshAccount(): Promise<Account | null> {
  try {
    const r = await api.accountMe();
    useAccount.setState({ account: r.account });
    return r.account;
  } catch {
    return null;
  }
}

let linkWatch = 0;
/** While the link is open on the wallet app, look every few seconds whether the wallet has signed. */
function watchForWallet(until: number) {
  window.clearInterval(linkWatch);
  const before = useAccount.getState().account?.address ?? null;
  linkWatch = window.setInterval(async () => {
    if (!useAccount.getState().walletLink || Date.now() > until) {
      window.clearInterval(linkWatch);
      if (Date.now() > until) useAccount.setState({ walletLink: null });
      return;
    }
    if (document.hidden) return;
    const acc = await refreshAccount();
    if (acc?.address && acc.address !== before) {
      window.clearInterval(linkWatch);
      useAccount.setState({ walletLink: null });
      void holderUi.load();
      actions.toast("Wallet linked. Its holder perks follow you to every browser you sign in on.");
    }
  }, 4000);
}

let emailWatch = 0;
function watchForEmail() {
  window.clearInterval(emailWatch);
  const until = Date.now() + ACCOUNT_LIMITS.emailLinkMinutes * 60_000;
  emailWatch = window.setInterval(async () => {
    if (!useAccount.getState().emailAdding || Date.now() > until) return window.clearInterval(emailWatch);
    if (document.hidden) return;
    const acc = await refreshAccount();
    if (acc?.email) {
      window.clearInterval(emailWatch);
      useAccount.setState({ emailAdding: null });
    }
  }, 5000);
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
      const signed = await signWithWallet(async (who) => (await api.accountWalletNonce({ visitorId: v, ...who })).message);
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

  // ---- one account, two ways in ---------------------------------------------------------------------

  /** Link a wallet in this browser (an extension, or a phone wallet through the picker) to the account. */
  async linkWallet() {
    useAccount.setState({ busy: "link", error: "" });
    try {
      const v = useStore.getState().visitorId;
      const signed = await signWithWallet(async (who) => (await api.accountWalletNonce({ visitorId: v, ...who, purpose: "link" })).message);
      const r = await api.accountWalletLink({ visitorId: v, message: signed.message, signature: signed.signature });
      useAccount.setState({ account: r.account, busy: "", walletLink: null });
      void holderUi.load();
      actions.toast("Wallet linked. It signs in to this account, and its holder perks follow you to every browser you sign in on.");
    } catch (err) {
      useAccount.setState({ busy: "", error: walletError(err) });
    }
  },

  /** A one-time link to open in a wallet app's own browser (phones): wait there for the signature. */
  async walletLinkCode() {
    useAccount.setState({ busy: "link", error: "" });
    try {
      const r = await api.accountWalletLinkCode();
      useAccount.setState({ busy: "", walletLink: r });
      watchForWallet(r.expiresAt);
    } catch (err) {
      useAccount.setState({ busy: "", error: err instanceof ApiFailure ? err.message : "That didn't work. Please try again." });
    }
  },
  cancelWalletLink: () => useAccount.setState({ walletLink: null }),

  async unlinkWallet() {
    try {
      const r = await api.accountWalletUnlink();
      useAccount.setState({ account: r.account });
      actions.toast("Wallet unlinked. Browsers keep any holder check they did themselves.");
    } catch (err) {
      useAccount.setState({ error: err instanceof ApiFailure ? err.message : "That didn't work. Please try again." });
    }
  },

  /** In the wallet app's browser, opened from the link: sign, and the wallet joins that account. */
  async signLinkHere() {
    const l = useAccount.getState().linkingFor;
    if (!l) return;
    useAccount.setState({ busy: "link", error: "" });
    try {
      const v = useStore.getState().visitorId;
      const signed = await signWithWallet(async (who) => (await api.accountWalletNonce({ visitorId: v, ...who, purpose: "link" })).message);
      const r = await api.accountWalletLinkWithCode({ code: l.code, visitorId: v, message: signed.message, signature: signed.signature });
      useAccount.setState({ busy: "", linkingFor: { ...l, done: r.address } });
    } catch (err) {
      useAccount.setState({ busy: "", error: walletError(err) });
    }
  },
  closeLinking: () => useAccount.setState({ linkingFor: null, open: false }),

  /** Add an email to a wallet account: a link goes to it, and opening it adds the email. */
  async addEmail(email: string) {
    useAccount.setState({ busy: "addEmail", error: "" });
    try {
      await api.accountEmailAdd({ visitorId: useStore.getState().visitorId, email });
      useAccount.setState({ busy: "", emailAdding: email });
      watchForEmail();
    } catch (err) {
      useAccount.setState({ busy: "", error: err instanceof ApiFailure ? err.message : "The email didn't go out. Please try again." });
    }
  },

  /** The link from the email: anyone opening it only confirms the address; nobody is signed in by it. */
  async openAddEmail(token: string) {
    useAccount.setState({ open: true, busy: "verify", error: "" });
    try {
      const r = await api.accountEmailAddVerify(token);
      useAccount.setState({ busy: "", open: !!useAccount.getState().account });
      if (useAccount.getState().account) await refreshAccount();
      actions.toast(`${r.email} is added to your account. You can sign in with it on any device.`);
    } catch (err) {
      useAccount.setState({ busy: "", error: err instanceof ApiFailure ? err.message : "That link didn't work. Ask for a new one in your account." });
    }
  },

  /** The link from the email (?signin=…): first show who it signs in as. */
  async openLink(token: string) {
    useAccount.setState({ busy: "verify", open: true, error: "" });
    try {
      const r = await api.accountEmailPeek(token, useStore.getState().visitorId);
      useAccount.setState({ busy: "", pendingLink: { token, email: r.email, sameBrowser: r.sameBrowser } });
    } catch (err) {
      useAccount.setState({ busy: "", error: err instanceof ApiFailure ? err.message : "That link didn't work. Ask for a new one." });
    }
  },

  /** "Sign in as …?" answered yes. */
  async confirmLink() {
    const link = useAccount.getState().pendingLink;
    if (!link) return;
    useAccount.setState({ busy: "verify", error: "" });
    try {
      const r = await api.accountEmailVerify(link.token, useStore.getState().visitorId);
      signedIn(r.token, r.account, r.sameBrowser);
    } catch (err) {
      useAccount.setState({ busy: "", pendingLink: null, error: err instanceof ApiFailure ? err.message : "That link didn't work. Ask for a new one." });
    }
  },

  /** "Sign in as …?" answered no. */
  cancelLink() {
    useAccount.setState({ pendingLink: null, open: false });
  },

  async signOut() {
    try {
      await api.accountSignOut();
    } catch {
      /* signed out here anyway */
    }
    stopSync();
    setAccountToken(null);
    keepLocal(null);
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
      await push().catch(() => {}); // so this week's latest work is in the report
      await api.scheduleRun(id);
      await pull();
      await accountUi.loadSchedules();
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "It didn't run. Please try again.");
      await accountUi.loadSchedules();
    }
  },
};

/** Signing in or out in another tab of this browser applies here too. */
let watching = false;
function watchOtherTabs() {
  if (watching) return;
  watching = true;
  addEventListener("storage", (e) => {
    if (e.key !== "agentfloor.account") return;
    const signedInHere = !!useAccount.getState().account;
    if (e.newValue && !signedInHere) resume();
    else if (!e.newValue && signedInHere) {
      stopSync();
      useAccount.setState({ account: null, schedules: [], syncedAt: null });
    }
  });
}

/** A saved session: check it, then keep this tab in sync. */
function resume() {
  void api
    .accountMe()
    .then((r) => {
      useAccount.setState({ account: r.account });
      startSync();
      window.setTimeout(() => void importFromFiles(r.account.id).then(() => pull().catch(() => {})), 10_000);
    })
    .catch((err) => {
      if (err instanceof ApiFailure && err.code === "token") setAccountToken(null);
    });
}

/** On start: a sign-in link in the address, or a saved session. */
export function startAccount() {
  watchOtherTabs();
  const u = new URL(location.href);
  const linkWallet = u.searchParams.get("linkwallet");
  const addEmail = u.searchParams.get("addemail");
  if (linkWallet || addEmail) {
    u.searchParams.delete("linkwallet");
    u.searchParams.delete("addemail");
    history.replaceState(null, "", u.toString());
    if (linkWallet && /^[0-9a-f]{48}$/.test(linkWallet)) {
      useAccount.setState({ open: true, busy: "verify", error: "" });
      void api
        .accountWalletLinkPeek(linkWallet)
        .then((r) => useAccount.setState({ busy: "", linkingFor: { code: linkWallet, email: r.email, hasWallet: r.hasWallet } }))
        .catch((err) => useAccount.setState({ busy: "", error: err instanceof ApiFailure ? err.message : "That link didn't work. Make a new one in your account." }));
    }
    if (addEmail && /^[0-9a-f]{48}$/.test(addEmail)) void accountUi.openAddEmail(addEmail);
    if (accountToken()) resume();
    return;
  }
  const link = u.searchParams.get("signin");
  if (link) {
    u.searchParams.delete("signin");
    history.replaceState(null, "", u.toString());
    if (/^[0-9a-f]{48}$/.test(link)) void accountUi.openLink(link);
    if (accountToken()) resume(); // a link never signs you out until you say yes
    return;
  }
  if (!accountToken()) return;
  resume();
}

if (import.meta.env.DEV) Object.assign(window, { __account: { signedIn, useAccount, accountUi } }); // for local tests and films
