/* AgentFloor help desk bubble: <script src="https://agentfloor.works/help.js" data-help="SLUG" async></script>
   Adds one iframe in the bottom-right corner. The chat runs on agentfloor.works inside it and answers from
   the help center made with Support Desk. */
(function () {
  var s = document.currentScript || document.querySelector("script[data-help]");
  if (!s || window.__agentfloorHelp) return;
  var slug = s.getAttribute("data-help") || "";
  if (!/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/.test(slug)) return;
  window.__agentfloorHelp = true;
  var origin = new URL(s.src, location.href).origin;
  var f = document.createElement("iframe");
  f.src = origin + "/h/" + slug + "/bubble";
  f.title = "Help chat";
  f.setAttribute("allowtransparency", "true");
  var st = f.style;
  st.position = "fixed";
  st.right = "8px";
  st.bottom = "8px";
  st.border = "0";
  st.background = "transparent";
  st.colorScheme = "light";
  st.zIndex = "2147483000";
  st.maxWidth = "calc(100vw - 16px)";
  st.maxHeight = "calc(100vh - 16px)";
  var size = function (open) {
    st.width = open ? "400px" : "80px";
    st.height = open ? "640px" : "80px";
  };
  size(false);
  window.addEventListener("message", function (e) {
    if (e.source !== f.contentWindow || e.origin !== origin || !e.data || !e.data.agentfloorHelp) return;
    size(!!e.data.open);
  });
  (document.body || document.documentElement).appendChild(f);
})();
