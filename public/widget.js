/* AgentFloor chat bubble: <script src="https://agentfloor.works/widget.js" data-office="ID" async></script>
   Adds one iframe in the bottom-right corner. The chat itself runs on agentfloor.works inside it. */
(function () {
  var s = document.currentScript || document.querySelector("script[data-office]");
  if (!s || window.__agentfloorWidget) return;
  var id = s.getAttribute("data-office") || "";
  if (!/^[0-9a-f]{12}$/.test(id)) return;
  window.__agentfloorWidget = true;
  var origin = new URL(s.src, location.href).origin;
  var f = document.createElement("iframe");
  f.src = origin + "/widget?id=" + id;
  f.title = "Chat";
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
    if (e.source !== f.contentWindow || e.origin !== origin || !e.data || !e.data.agentfloorWidget) return;
    size(!!e.data.open);
  });
  (document.body || document.documentElement).appendChild(f);
})();
