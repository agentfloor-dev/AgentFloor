/* An AgentFloor leader on your site: <script src="https://agentfloor.works/embed.js" data-leader="ada" async></script>
   Adds one Ask box (an iframe) right where the script is. The questions go to agentfloor.works and the leader
   answers there; nothing from your page is read. Leaders: jason, ada, marcus, owen, dante, viktor, nora, milo,
   iris, evelyn, audrey, simone. Pick one and copy the code at https://agentfloor.works/embed */
(function () {
  var s = document.currentScript;
  if (!s) return;
  var id = (s.getAttribute("data-leader") || "jason").toLowerCase();
  if (!/^[a-z]{2,12}$/.test(id)) return;
  var origin = new URL(s.src, location.href).origin;
  var f = document.createElement("iframe");
  f.src = origin + "/embed/ask/" + id;
  f.title = "Ask an AgentFloor leader";
  f.loading = "lazy";
  f.setAttribute("allowtransparency", "true");
  var st = f.style;
  st.display = "block";
  st.width = "100%";
  st.maxWidth = "460px";
  st.height = "190px";
  st.border = "0";
  st.background = "transparent";
  st.colorScheme = "light";
  window.addEventListener("message", function (e) {
    if (e.source !== f.contentWindow || e.origin !== origin || !e.data || !e.data.agentfloorEmbed) return;
    var h = Number(e.data.h);
    if (h > 0) st.height = Math.min(720, Math.max(150, h + 4)) + "px";
  });
  s.parentNode.insertBefore(f, s.nextSibling);
})();
