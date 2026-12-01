// The chat page's conversations: one per thread, with whoever it's with (one person, or the whole team
// through Jason). Kept in this browser; signed in, they follow the account like results do.
import { create } from "zustand";
import { LIMITS } from "../../shared/api";
import type { EmployeeId } from "../../shared/team";

export type ChatWho = EmployeeId | "team";

export interface ConvMsg {
  role: "user" | "assistant";
  content: string;
  at: number;
  /** an error or notice, not part of the history sent to the model */
  note?: boolean;
  /** a file the visitor attached with this message */
  file?: string;
}

export interface Conversation {
  id: string;
  who: ChatWho;
  title: string;
  messages: ConvMsg[];
  createdAt: number;
  updatedAt: number;
  /** a document shared in this thread (text), sent with each message */
  doc?: { name: string; text: string };
}

export const CONV_LIMITS = { conversations: 50, messages: 80, title: 60, docChars: 80_000 } as const;
const KEY = "agentfloor.conversations";

export function sanitizeConversations(list: unknown): Conversation[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((c): c is Conversation => !!c && typeof c === "object" && typeof (c as Conversation).id === "string" && typeof (c as Conversation).who === "string" && Array.isArray((c as Conversation).messages))
    .map((c) => ({
      ...c,
      title: String(c.title ?? "").slice(0, CONV_LIMITS.title),
      messages: c.messages.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string").slice(-CONV_LIMITS.messages),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, CONV_LIMITS.conversations);
}

function load(): Conversation[] {
  try {
    return sanitizeConversations(JSON.parse(localStorage.getItem(KEY) || "[]"));
  } catch {
    return [];
  }
}

/** A short title from the first message. */
export function titleFrom(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= CONV_LIMITS.title) return t || "New chat";
  const cut = t.slice(0, CONV_LIMITS.title - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > 30 ? cut.slice(0, sp) : cut).replace(/[,.;:!?-]+$/, "")}…`;
}

/** What goes to the model: the last turns, starting with the visitor, notes left out. */
export function historyFor(messages: ConvMsg[]): { role: "user" | "assistant"; content: string }[] {
  const h = messages.filter((m) => !m.note).slice(-LIMITS.chatHistory);
  const first = h.findIndex((m) => m.role === "user");
  return (first < 0 ? [] : h.slice(first)).map((m) => ({ role: m.role, content: m.content.slice(0, LIMITS.chatMessageChars * 4) }));
}

export const useConversations = create<{
  list: Conversation[];
  /** the open thread, or null for a fresh one with `who` */
  activeId: string | null;
  who: ChatWho;
  pending: string | null;
  /** the id of a reply still being typed out on screen */
  typing: string | null;
}>(() => ({ list: load(), activeId: null, who: "team", pending: null, typing: null }));

let saveTimer = 0;
function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(useConversations.getState().list));
    } catch {
      // storage full: drop the oldest half and try once more
      const keep = useConversations.getState().list.slice(0, Math.floor(CONV_LIMITS.conversations / 2));
      useConversations.setState({ list: keep });
      try {
        localStorage.setItem(KEY, JSON.stringify(keep));
      } catch {
        /* give up quietly */
      }
    }
  }, 300);
}
useConversations.subscribe((s, p) => s.list !== p.list && persist());

/** Who to talk to about a result: the person (or desk lead) who made it, else the whole team. */
export function authorOf(extraKind: string | undefined, meeting: boolean): ChatWho {
  if (meeting) return "grace";
  const by: Record<string, EmployeeId> = { site: "ravi", app: "mateo", launch: "marcus", commerce: "owen", creative: "dante", onchain: "viktor", images: "pablo", analysis: "sofia", workbook: "sofia", deck: "kenji", replay: "grace" };
  return (extraKind && by[extraKind]) || "team";
}

/**
 * "Continue in chat": a new thread about a result, with the result attached as its document, saved
 * straight away so the chat page (opened next) has it. Returns the thread id.
 */
export function startThreadAbout(who: ChatWho, title: string, markdown: string): string {
  const now = Date.now();
  const id = `c${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const name = title.slice(0, 120);
  const conv: Conversation = {
    id,
    who,
    title: `About: ${title}`.slice(0, CONV_LIMITS.title),
    messages: [{ role: "assistant", content: `I have "${name}" open. What would you like to talk about? Ask a question, or tell me what to change.`, at: now }],
    createdAt: now,
    updatedAt: now,
    doc: { name, text: markdown.slice(0, CONV_LIMITS.docChars) },
  };
  convs.upsert(conv);
  try {
    localStorage.setItem(KEY, JSON.stringify(useConversations.getState().list));
  } catch {
    /* the debounced save tries again */
  }
  return id;
}

export const convs = {
  get: (id: string | null) => useConversations.getState().list.find((c) => c.id === id) ?? null,
  /** Start (or continue) a thread with someone. */
  open(who: ChatWho, id: string | null = null) {
    useConversations.setState({ who, activeId: id });
  },
  upsert(c: Conversation) {
    const list = [c, ...useConversations.getState().list.filter((x) => x.id !== c.id)].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, CONV_LIMITS.conversations);
    useConversations.setState({ list });
  },
  remove(id: string) {
    useConversations.setState((s) => ({ list: s.list.filter((c) => c.id !== id), activeId: s.activeId === id ? null : s.activeId }));
  },
  /** Merge threads from the account (newer wins). */
  merge(incoming: Conversation[]) {
    const byId = new Map(useConversations.getState().list.map((c) => [c.id, c]));
    for (const c of sanitizeConversations(incoming)) {
      const have = byId.get(c.id);
      if (!have || have.updatedAt < c.updatedAt) byId.set(c.id, c);
    }
    useConversations.setState({ list: sanitizeConversations([...byId.values()]) });
  },
};
