import { currentProfileBlock } from "./profile/profile";
import { memory, rememberFrom } from "./trust/memory";
import { hireDef } from "./hires/hires";
import { LIMITS } from "../shared/api";
import type { EmployeeId } from "../shared/team";
import { api, ApiFailure } from "./api";
import type { OfficeScene } from "./office/scene";
import { actions, useStore, type ChatMsg } from "./store";
import { awardEmployees } from "./progress/progress";
import { TEAM } from "../shared/team";
import type { OfficeCommand } from "../shared/office";
import { sendTo } from "./commands";
import { useBoard } from "./board/board";
import { COLUMNS } from "./board/cards";
import { TEAM_BY_ID } from "../shared/team";

/** The task board as plain text for Lucia (titles, owners, columns). */
function boardSummary(): string {
  const cards = useBoard.getState().cards;
  if (!cards.length) return "The board is empty.";
  return COLUMNS.map((col) => {
    const list = cards.filter((c) => c.col === col.id).slice(-25);
    return `${col.label} (${list.length}):\n${list.map((c) => `- ${c.title}${c.who ? ` [${TEAM_BY_ID[c.who].name}]` : ""}`).join("\n") || "- (none)"}`;
  }).join("\n\n").slice(0, 2900);
}

const ANNOUNCE: Record<OfficeCommand["action"], string> = {
  meeting: "📣 Everyone, meeting room please!",
  home: "📣 Back to your desks, team!",
  break: "☕ Break time, everyone!",
  coffee: "☕ Coffee round!",
  lounge: "🛋️ Take a seat in the lounge!",
};

/** Jason calls the move out, then everyone heads off. */
function runOfficeCommand(scene: OfficeScene, cmd: OfficeCommand) {
  const ids = (cmd.who === "all" ? TEAM.map((e) => e.id).filter((id) => id !== "rosa") : cmd.who).filter((id) => id !== "rosa");
  if (!ids.length) return;
  scene.setStatus("jason", ANNOUNCE[cmd.action], "work", 2600);
  window.setTimeout(() => sendTo(scene, ids, cmd.action), 900);
}

/** `voice`: asked on a phone call, so the answer should be short and plain enough to say out loud. */
export async function sendChat(scene: OfficeScene, id: EmployeeId, text: string, opts: { voice?: boolean } = {}) {
  const content = text.trim().slice(0, LIMITS.chatMessageChars);
  if (!content) return;
  const s = useStore.getState();
  if (s.chatPending) return;
  const history: ChatMsg[] = [...(s.chats[id] ?? []), { role: "user", content }];
  const keep = rememberFrom(content);
  if (keep) memory.add(id, keep, "you");
  useStore.setState({ chats: { ...s.chats, [id]: history }, chatPending: id });

  const canAnimate = !s.running;
  let command: OfficeCommand | undefined;
  if (canAnimate) {
    scene.setStatus(id, "Typing…", "work");
    scene.setWorking(id, true);
  }
  try {
    const doc = id === "hana" ? s.hanaDoc : null;
    const res = await api.chat({
      visitorId: s.visitorId,
      employeeId: id,
      ...(hireDef(id) ? { hire: hireDef(id) } : {}),
      ...(doc ? { document: doc.text, documentName: doc.name } : {}),
      ...(id === "lucia" ? { board: boardSummary() } : {}),
      ...(memory.block(id) ? { memory: memory.block(id) } : {}),
      ...(currentProfileBlock() ? { profile: currentProfileBlock() } : {}),
      messages: history
        .filter((m) => !m.note)
        .slice(-LIMITS.chatHistory)
        .map(({ role, content }, i, all) => ({
          role,
          content: (opts.voice && i === all.length - 1 && role === "user" ? `${content}\n\n(We're on a phone call: answer out loud in two or three short sentences, no lists, headings or formatting.)` : content).slice(0, LIMITS.chatMessageChars * 4),
        })),
    });
    actions.setQuota(res.quota);
    actions.noteMode(res.mode);
    append(id, { role: "assistant", content: res.reply });
    command = res.command;
    if (res.mode !== "demo") awardEmployees([id]);
  } catch (err) {
    const msg = err instanceof ApiFailure ? err.message : "Couldn't send that message. Please try again.";
    if (err instanceof ApiFailure) actions.setQuota(err.quota);
    append(id, { role: "assistant", content: msg, note: true });
  } finally {
    useStore.setState({ chatPending: null });
    if (canAnimate) {
      scene.setWorking(id, false);
      scene.clearStatus(id);
    }
  }
  if (command && id === "jason") runOfficeCommand(scene, command);
}

function append(id: EmployeeId, msg: ChatMsg) {
  useStore.setState((s) => ({ chats: { ...s.chats, [id]: [...(s.chats[id] ?? []), msg] } }));
}
