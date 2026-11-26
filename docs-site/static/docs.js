// Docs search (a small JSON index, no third parties) and the mobile menu.
(() => {
  const q = document.getElementById("q");
  const box = document.getElementById("results");
  let index = null;
  const load = () => (index ??= fetch("/search-index.json").then((r) => r.json()));
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  q?.addEventListener("focus", load);
  q?.addEventListener("input", async () => {
    const term = q.value.trim().toLowerCase();
    if (term.length < 2) return (box.hidden = true);
    const words = term.split(/\s+/);
    const hits = (await load())
      .map((p) => {
        const hay = `${p.title} ${p.text}`.toLowerCase();
        const score = words.every((w) => hay.includes(w)) ? words.reduce((a, w) => a + (p.title.toLowerCase().includes(w) ? 5 : 1), 0) : 0;
        const at = hay.indexOf(words[0]);
        return { p, score, snippet: p.text.slice(Math.max(0, at - 40 - p.title.length), Math.max(0, at - p.title.length) + 90) };
      })
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
    box.innerHTML = hits.length
      ? hits.map((h) => `<li><a href="${h.p.url}"><b>${esc(h.p.title)}</b><small>…${esc(h.snippet.trim())}…</small></a></li>`).join("")
      : `<li><a href="/faq"><b>No results</b><small>Try other words, or see the FAQ.</small></a></li>`;
    box.hidden = false;
  });
  q?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") box.hidden = true;
    if (e.key === "Enter") box.querySelector("a")?.click();
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search")) box.hidden = true;
  });
  const menu = document.querySelector(".menu");
  const side = document.getElementById("side");
  menu?.addEventListener("click", () => {
    const open = side.classList.toggle("open");
    menu.setAttribute("aria-expanded", String(open));
  });
})();
