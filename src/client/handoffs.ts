// The handoff tray: what one desk sends another, kept in this browser (localStorage) until the owner adds it or
// says not now. Sending one walks the person who made it over to the desk that takes it, with a word about it.
import { create } from "zustand";
import { DESKS, prune, ROUTES, type Handoff, type HandoffKind } from "../shared/handoff";
import { TEAM_BY_ID } from "../shared/team";
import { services } from "./services";
import { actions, useStore } from "./store";

const KEY = "agentfloor.handoffs";
const load = (): Handoff[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? prune(v as Handoff[]) : [];
  } catch {
    return [];
  }
};
export const useHandoffs = create<{ list: Handoff[]; open: boolean }>(() => ({ list: load(), open: false }));
const save = (list: Handoff[]) => {
  const next = prune(list);
  useHandoffs.setState({ list: next });
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: it lasts for this tab */
  }
};
addEventListener("storage", (e) => e.key === KEY && useHandoffs.setState({ list: load() }));

const first = (id: string) => TEAM_BY_ID[id as keyof typeof TEAM_BY_ID]?.name ?? id;

/** In the office: the sender walks over to whoever takes it, says what it is, and goes back. */
async function carry(h: Handoff, line: string) {
  const s = services.scene;
  if (!s || useStore.getState().running) return;
  try {
    s.setBusy(h.by, true);
    const ok = await s.walkTo(h.by, { kind: "visit", id: h.for });
    if (ok) {
      s.say(h.by, line, 4);
      await s.wait(1800);
      s.say(h.for, "Got it, thanks!", 3);
      await s.wait(1600);
    }
  } finally {
    s.setBusy(h.by, false);
    void s.goHome(h.by);
  }
}

export const handoffs = {
  /** Send one to the next desk; a newer handoff of the same thing replaces one still waiting. */
  send(kind: HandoffKind, h: Omit<Handoff, "id" | "kind" | "from" | "to" | "by" | "for" | "createdAt" | "status">, line: string, sameAs?: string) {
    const route = ROUTES[kind];
    const id = `${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const full: Handoff = { ...h, ...route, id, kind, createdAt: Date.now(), status: "waiting" };
    const list = useHandoffs.getState().list.filter((x) => !(sameAs && x.status === "waiting" && x.kind === kind && x.title === sameAs));
    save([full, ...list]);
    actions.toast(`${first(route.by)} took it to ${first(route.for)} at ${DESKS[route.to].name}. It waits there for your OK.`);
    void carry(full, line);
    return full;
  },
  done(id: string, status: "added" | "dismissed", into?: string) {
    save(useHandoffs.getState().list.map((h) => (h.id === id ? { ...h, status, doneAt: Date.now(), ...(into ? { into } : {}) } : h)));
  },
  reopen(id: string) {
    save(useHandoffs.getState().list.map((h) => (h.id === id ? { ...h, status: "waiting" as const, doneAt: undefined, into: undefined } : h)));
  },
  remove(id: string) {
    save(useHandoffs.getState().list.filter((h) => h.id !== id));
  },
  open: () => useHandoffs.setState({ open: true }),
  close: () => useHandoffs.setState({ open: false }),
};
