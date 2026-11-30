import { ACTIONS, send } from "./shared.js";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "agentfloor", title: "Send to the AgentFloor team", contexts: ["page", "selection", "link"] });
    for (const a of ACTIONS) chrome.contextMenus.create({ id: `agentfloor:${a.id}`, parentId: "agentfloor", title: a.title, contexts: ["page", "selection", "link"] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !String(info.menuItemId).startsWith("agentfloor:")) return;
  void send(tab, String(info.menuItemId).slice("agentfloor:".length));
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  // the AgentFloor tab asks for the page that was sent to it (once: it's removed as it's handed over)
  if (msg?.type === "agentfloor-take-handoff") {
    if (!/^https:\/\/(www\.)?agentfloor\.works\//.test(sender.url || "")) return false;
    void chrome.storage.session.get("handoff").then(async ({ handoff }) => {
      if (handoff) await chrome.storage.session.remove("handoff");
      reply(handoff ?? null);
    });
    return true;
  }
  if (msg?.type === "agentfloor-send" && msg.tab) {
    void send(msg.tab, msg.action).then(() => reply({ ok: true }));
    return true;
  }
  return false;
});
