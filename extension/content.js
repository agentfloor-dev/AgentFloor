// On agentfloor.works: pass the page you sent to the office (it fills the task box, you press Give).
// Content scripts can't read the extension's session storage, so the background hands it over.
async function deliver() {
  const handoff = await chrome.runtime.sendMessage({ type: "agentfloor-take-handoff" }).catch(() => null);
  if (!handoff || Date.now() - handoff.at > 10 * 60 * 1000) return;
  const post = () => window.postMessage({ source: "agentfloor-extension", type: "handoff", task: handoff.task, page: handoff.page }, location.origin);
  // the app may still be loading: post until it says it has it
  let tries = 0;
  const ack = (e) => {
    if (e.source === window && e.data?.source === "agentfloor-app" && e.data.type === "handoff-received") {
      window.removeEventListener("message", ack);
      clearInterval(t);
    }
  };
  window.addEventListener("message", ack);
  const t = setInterval(() => {
    if (++tries > 40) return clearInterval(t);
    post();
  }, 500);
  post();
}
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "agentfloor-handoff") void deliver();
});
void deliver();
