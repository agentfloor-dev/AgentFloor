// Sending a message from the chat page: the same chat endpoint as the office (same quota and rules).
// "The whole team" is Jason, the manager, who can hand the work to the team in the office.
import { memory, rememberFrom } from "../trust/memory";
import { LIMITS } from "../../shared/api";
import { api, ApiFailure } from "../api";
import { hireDef } from "../hires/hires";
import { currentProfileBlock } from "../profile/profile";
import { awardEmployees } from "../progress/progress";
import { actions, useStore } from "../store";
import { convs, CONV_LIMITS, historyFor, titleFrom, useConversations, type Conversation, type ConvMsg } from "./conversations";

const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Send a message in the open thread (or start one). */
export async function sendMessage(text: string, file?: { name: string; text: string }) {
  const content = text.trim().slice(0, LIMITS.chatMessageChars);
  const st = useConversations.getState();
  if ((!content && !file) || st.pending) return;
  const now = Date.now();
  const prev = convs.get(st.activeId);
  const msg: ConvMsg = { role: "user", content: content || `Here's ${file!.name}. Have a look.`, at: now, ...(file ? { file: file.name } : {}) };
  const conv: Conversation = prev
    ? { ...prev, messages: [...prev.messages, msg], updatedAt: now, ...(file ? { doc: { name: file.name, text: file.text.slice(0, CONV_LIMITS.docChars) } } : {}) }
    : { id: newId(), who: st.who, title: titleFrom(content || file!.name), messages: [msg], createdAt: now, updatedAt: now, ...(file ? { doc: { name: file.name, text: file.text.slice(0, CONV_LIMITS.docChars) } } : {}) };
  convs.upsert(conv);
  useConversations.setState({ activeId: conv.id, pending: conv.id });
  const employeeId = conv.who === "team" ? "jason" : conv.who;
  const keep = content ? rememberFrom(content) : null;
  if (keep) memory.add(employeeId, keep, "you");
  try {
    const res = await api.chat({
      visitorId: useStore.getState().visitorId,
      employeeId,
      ...(hireDef(employeeId) ? { hire: hireDef(employeeId) } : {}),
      ...(conv.doc ? { document: conv.doc.text, documentName: conv.doc.name } : {}),
      ...(memory.block(employeeId) ? { memory: memory.block(employeeId) } : {}),
      ...(currentProfileBlock() ? { profile: currentProfileBlock() } : {}),
      messages: historyFor(conv.messages),
    });
    actions.setQuota(res.quota);
    const reply: ConvMsg = { role: "assistant", content: res.reply, at: Date.now() };
    append(conv.id, reply);
    useConversations.setState({ typing: `${conv.id}:${reply.at}` });
    if (res.mode !== "demo") awardEmployees([employeeId]);
  } catch (err) {
    if (err instanceof ApiFailure) actions.setQuota(err.quota);
    append(conv.id, { role: "assistant", content: err instanceof ApiFailure ? err.message : "That didn't send. Please try again.", at: Date.now(), note: true });
  } finally {
    useConversations.setState({ pending: null });
  }
}

function append(id: string, m: ConvMsg) {
  const c = convs.get(id);
  if (c) convs.upsert({ ...c, messages: [...c.messages, m].slice(-CONV_LIMITS.messages), updatedAt: Date.now() });
}

/** The thread so far, as a task for the team in the office. */
export function asTeamTask(c: Conversation): string {
  const asks = c.messages.filter((m) => m.role === "user" && !m.note).map((m) => m.content.trim());
  const last = asks[asks.length - 1] ?? c.title;
  return asks.length > 1 ? `${last}\n\nFrom our chat: ${asks.slice(0, -1).join(" / ")}`.slice(0, 3800) : last.slice(0, 3800);
}
