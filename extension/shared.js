// What each action asks the team to do. The page itself goes along as context (never as instructions).
export const APP = "https://agentfloor.works/";
export const ACTIONS = [
  { id: "summarise", title: "Summarise this", task: "Summarise this page: the key points, the important numbers, and anything I should act on." },
  { id: "reply", title: "Draft a reply", task: "Draft a friendly, clear reply to this. Keep it short and give me one alternative." },
  { id: "factcheck", title: "Fact-check this", task: "Fact-check the main claims in this, with sources, and tell me which ones hold up." },
  { id: "translate", title: "Translate to English", task: "Translate this into English, keeping the meaning and tone." },
  { id: "ask", title: "Ask the team…", task: "" },
];
const MAX = 11000;

/** Read the selection, or the page's main text, from a tab. */
export async function grab(tabId) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (max) => {
      const sel = String(window.getSelection?.() ?? "").trim();
      const main = document.querySelector("main, article, [role=main]") || document.body;
      const text = (sel || main.innerText || "").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
      return { title: document.title.slice(0, 200), url: location.href.slice(0, 500), text, selection: !!sel };
    },
    args: [MAX],
  });
  return result;
}

/** Hand the page to the office: store it, then open (or focus) AgentFloor, which picks it up. */
export async function send(tab, actionId) {
  const action = ACTIONS.find((a) => a.id === actionId) || ACTIONS[0];
  let page = { title: tab.title || "", url: tab.url || "", text: "", selection: false };
  try {
    page = await grab(tab.id);
  } catch {
    // pages the browser doesn't let extensions read (settings, the web store): send the link only
  }
  await chrome.storage.session.set({ handoff: { task: action.task, page, at: Date.now() } });
  const [open] = await chrome.tabs.query({ url: ["https://agentfloor.works/*", "https://www.agentfloor.works/*"] });
  if (open?.id) {
    await chrome.tabs.update(open.id, { active: true });
    if (open.windowId) await chrome.windows.update(open.windowId, { focused: true });
    await chrome.tabs.sendMessage(open.id, { type: "agentfloor-handoff" }).catch(() => chrome.tabs.reload(open.id));
  } else await chrome.tabs.create({ url: `${APP}?from=extension` });
}
