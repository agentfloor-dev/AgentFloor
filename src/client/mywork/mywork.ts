// My work: every result is kept whole in this browser (IndexedDB), so closing the tab doesn't lose it. The last
// few come back on the next visit, and My work lists all of them to open again: the website with its preview,
// the game you can play, the kit with its buttons. Nothing is sent anywhere.
import { create } from "zustand";
import { actions, useStore, type Result } from "../store";

const DB_NAME = "agentfloor-work";
const STORE = "results";
/** the most kept; the oldest go first */
export const MY_WORK_MAX = 150;
/** how many come back into the results list on a new visit (the list holds 20) */
const RESTORE = 20;

export interface WorkItem {
  id: string;
  title: string;
  kind: string;
  createdAt: number;
  /** a published page's link, when it has one */
  url?: string;
  slug?: string;
}
interface Row extends WorkItem {
  result: Result;
}

export const useMyWork = create<{ open: boolean; items: WorkItem[]; ready: boolean; usage: number | null }>(() => ({ open: false, items: [], ready: false, usage: null }));

const KIND_LABEL: Record<string, string> = {
  site: "Website",
  app: "App",
  game: "Game",
  images: "Picture",
  deck: "Slides",
  workbook: "Spreadsheet",
  analysis: "Analysis",
  files: "Files",
  doc: "Document",
  launch: "Launch kit",
  launchweek: "Launch week",
  commerce: "Store kit",
  creative: "Video kit",
  onchain: "Chain kit",
  agent: "Agent kit",
  support: "Support kit",
  finance: "Finance kit",
  people: "People kit",
  legal: "Legal kit",
  podcast: "Podcast episode",
  events: "Event kit",
  datadesk: "Data kit",
  business: "Business kit",
  prospects: "Target companies",
  board: "Board of Advisors",
  replay: "Meeting replay",
};
export function kindOf(r: Result): string {
  if (r.meeting) return "Minutes";
  return (r.extra?.kind && KIND_LABEL[r.extra.kind]) || "Document";
}
function publishedOf(r: Result): { url?: string; slug?: string } {
  const ex = r.extra as { published?: { url?: string; slug?: string } } | undefined;
  return ex?.published?.slug ? { url: ex.published.url, slug: ex.published.slug } : {};
}
const itemOf = (r: Result): WorkItem => ({ id: r.id, title: r.title, kind: kindOf(r), createdAt: r.createdAt, ...publishedOf(r) });

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: "id" });
      s.createIndex("createdAt", "createdAt");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then(
    (d) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = d.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => resolve(req ? req.result : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

/** Everything kept, newest first, without the results themselves. */
async function listAll(): Promise<WorkItem[]> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const out: WorkItem[] = [];
    const req = d.transaction(STORE, "readonly").objectStore(STORE).index("createdAt").openCursor(null, "prev");
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve(out);
      const { result: _r, ...meta } = c.value as Row;
      out.push(meta);
      c.continue();
    };
    req.onerror = () => reject(req.error);
  });
}
const getRow = (id: string) => tx<Row>("readonly", (s) => s.get(id) as IDBRequest<Row>);

/** A copy the browser can store: functions and the like are dropped if a straight copy fails. */
function storable(r: Result): Result {
  try {
    structuredClone(r);
    return r;
  } catch {
    return JSON.parse(JSON.stringify(r)) as Result;
  }
}

async function put(r: Result) {
  const row: Row = { ...itemOf(r), result: storable(r) };
  await tx("readwrite", (s) => s.put(row));
  const items = [itemOf(r), ...useMyWork.getState().items.filter((x) => x.id !== r.id)].sort((a, b) => b.createdAt - a.createdAt);
  // the oldest go when there are too many
  const drop = items.slice(MY_WORK_MAX);
  if (drop.length) await tx("readwrite", (s) => { for (const d of drop) s.delete(d.id); });
  useMyWork.setState({ items: items.slice(0, MY_WORK_MAX) });
}

async function refreshUsage() {
  try {
    const e = await navigator.storage?.estimate?.();
    useMyWork.setState({ usage: e?.usage ?? null });
  } catch {
    // not available
  }
}

let started = false;
/** Bring the last results back, then keep every new or changed result. */
export async function startMyWork() {
  if (started || typeof indexedDB === "undefined") return;
  started = true;
  let items: WorkItem[] = [];
  try {
    items = await listAll();
  } catch {
    useMyWork.setState({ ready: true });
    return;
  }
  useMyWork.setState({ items, ready: true });

  // bring back the newest ones this tab doesn't have yet (the list stays newest first)
  const have = new Set(useStore.getState().results.map((r) => r.id));
  const want = items.filter((it) => !have.has(it.id)).slice(0, RESTORE);
  const back: Result[] = [];
  for (const it of want) {
    const row = await getRow(it.id).catch(() => undefined);
    if (row?.result) back.push(row.result);
  }
  const seen = new Map<string, Result>();
  if (back.length) {
    const results = [...useStore.getState().results, ...back].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
    for (const r of back) seen.set(r.id, r);
    useStore.setState({ results });
    actions.toast(back.length === 1 ? "Your work from last time is back. Find everything in My work." : `${back.length} things you made are back from last time. Find everything in My work.`);
  }
  for (const r of useStore.getState().results) seen.set(r.id, r);

  // keep every new result, and the latest version of one that changes (a website edit, a kit step)
  const timers = new Map<string, number>();
  useStore.subscribe((s) => {
    for (const r of s.results) {
      if (seen.get(r.id) === r) continue;
      seen.set(r.id, r);
      window.clearTimeout(timers.get(r.id));
      timers.set(
        r.id,
        window.setTimeout(() => {
          timers.delete(r.id);
          const latest = useStore.getState().results.find((x) => x.id === r.id) ?? r;
          put(latest).catch((err) => console.warn("My work: couldn't keep a result", err));
        }, 900),
      );
    }
  });
  void navigator.storage?.persist?.().catch(() => {});
}

export const myWork = {
  open: () => {
    useMyWork.setState({ open: true });
    void refreshUsage();
  },
  close: () => useMyWork.setState({ open: false }),
  /** Show one again in the results panel. */
  async show(id: string) {
    const s = useStore.getState();
    if (!s.results.some((r) => r.id === id)) {
      const row = await getRow(id).catch(() => undefined);
      if (!row?.result) {
        actions.toast("That one couldn't be opened.");
        return;
      }
      useStore.setState((st) => ({ results: [row.result, ...st.results.filter((r) => r.id !== id)].slice(0, 20) }));
    }
    useStore.setState({ currentResultId: id, tab: "result", sheetOpen: true });
    useMyWork.setState({ open: false });
  },
  async remove(id: string) {
    await tx("readwrite", (s) => s.delete(id)).catch(() => {});
    useMyWork.setState((st) => ({ items: st.items.filter((x) => x.id !== id) }));
    void refreshUsage();
  },
  /** A result kept here (for pinning it to your desk, say). */
  get: async (id: string) => (await getRow(id).catch(() => undefined))?.result ?? null,
};
