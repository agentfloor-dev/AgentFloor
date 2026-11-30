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
  if (msg?.type === "agentfloor-send" && msg.tab) {
    void send(msg.tab, msg.action).then(() => reply({ ok: true }));
    return true;
  }
  return false;
});
