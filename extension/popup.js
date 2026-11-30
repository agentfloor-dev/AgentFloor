import { ACTIONS, send } from "./shared.js";

const list = document.getElementById("list");
for (const a of ACTIONS) {
  const b = document.createElement("button");
  b.textContent = a.title;
  b.addEventListener("click", async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) await send(tab, a.id);
    window.close();
  });
  list.appendChild(b);
}
