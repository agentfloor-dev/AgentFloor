// AgentFloor service worker: makes the app installable and shows a friendly page when offline.
// It never caches the API or the app's own files (they change with every release).
const OFFLINE = "agentfloor-offline-v1";
const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AgentFloor</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;font:16px/1.5 system-ui,sans-serif;background:#F5F7FF;color:#0F172A;text-align:center"><div><h1 style="font-size:22px">You're offline</h1><p>The team is waiting. Reconnect and the office opens again.</p><button onclick="location.reload()" style="font:600 15px system-ui;background:#2F5BEA;color:#fff;border:0;border-radius:10px;padding:10px 16px">Try again</button></div></body></html>`;
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(OFFLINE).then((c) => c.put("/__offline", new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } }))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match("/__offline")));
});
// a click on a "result ready" notification opens (or focuses) the office
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c) return c.focus();
      return self.clients.openWindow("/office");
    }),
  );
});
