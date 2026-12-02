// The official $AGFL facts come from the server (/api/token-info), so the page and the AI team
// always show the same address. Once the token is live, a read-only ledger is shown.
(() => {
  const box = document.getElementById("token");
  if (!box) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const short = (a) => (a && a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a || "");
  const usd = (n) => (n == null ? "—" : `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: Number(n) < 1 ? 8 : 0 })}`);

  function show(info) {
    if (!info || !info.live || !info.address) return;
    $("token-status").textContent = `Live on ${info.chain || "Robinhood Chain"}.`;
    $("token-ca").textContent = info.address;
    const copy = $("token-copy");
    copy.hidden = false;
    copy.onclick = async () => {
      await navigator.clipboard.writeText(info.address);
      copy.textContent = "Copied";
      setTimeout(() => (copy.textContent = "Copy"), 1600);
    };
    const links = [];
    if (info.explorer) links.push(`<a href="${esc(info.explorer)}" target="_blank" rel="noopener">View on the explorer</a>`);
    if (info.launchpad) links.push(`<a href="${esc(info.launchpad)}" target="_blank" rel="noopener">Launch page</a>`);
    if (links.length) {
      $("token-links").innerHTML = links.join(" · ");
      $("token-links").hidden = false;
    }
    const l = info.ledger;
    const el = $("token-ledger");
    if (!l || !el) return;
    const top10 = l.topHolders ? l.topHolders.reduce((a, h) => a + h.share, 0).toFixed(1) : null;
    const rows = [
      ["Total supply", `${l.totalSupply} ${esc(l.symbol || "AGFL")}`],
      ["Holders", l.holders ?? "—"],
      ["Top 10 holders", top10 ? `${top10}% of supply (pools and lockers included)` : "—"],
      ["Contract owner", l.ownershipRenounced ? "Renounced" : l.owner ? short(l.owner) : "No owner function"],
      ["Upgradeable proxy", l.upgradeableProxy ? "Yes" : "No"],
      ["Special powers in the code", l.powers && l.powers.length ? esc(l.powers.join(", ")) : "None found"],
      ["Price", l.market ? usd(l.market.priceUsd) : "—"],
      ["Liquidity", l.market ? usd(l.market.liquidityUsd) : "—"],
      ["24 h volume", l.market ? usd(l.market.volume24hUsd) : "—"],
    ];
    el.innerHTML = `<h2>Ledger</h2><table>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("")}</table>
      <p class="token-read">Read live from Robinhood Chain, DexScreener and the explorer at ${esc(new Date(info.readAt).toLocaleString())}. Read-only data, not financial advice.</p>`;
    el.hidden = false;
  }


  // the burn report: every transfer to the dead address, counted from the chain by the server
  const DEAD = "0x000000000000000000000000000000000000dEaD";
  function showBurns(b) {
    const el = $("token-burns");
    if (!el || !b || !(b.totalSupply > 0)) return;
    const n = (v, d = 0) => Number(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
    const days = Array.isArray(b.byDay) ? b.byDay : [];
    const max = Math.max(1, ...days.map((d) => d.amount));
    const explorerRoot = b.explorer ? b.explorer.split("/token/")[0] : null;
    const deadLink = explorerRoot ? `${explorerRoot}/address/${DEAD}` : null;
    const table = days.length
      ? `<table><tr><th>Day (UTC)</th><th>Burned</th><th>Transfers</th><th></th></tr>${days
          .map((d) => `<tr><td>${esc(d.day)}</td><td class="n">${n(d.amount)}</td><td class="n">${n(d.transfers)}</td><td style="width:40%"><span class="bar" style="width:${Math.max(2, (d.amount / max) * 100).toFixed(1)}%"></span></td></tr>`)
          .join("")}</table>`
      : "";
    el.innerHTML = `<h2>Burn report</h2>
      <div class="burn-total"><b>${n(b.burned)}</b><span>$${esc(b.symbol || "AGFL")} burned, ${n(b.burnedPct, 2)}% of the ${n(b.totalSupply)} supply</span></div>
      ${table}
      <p class="token-read">Counted from Robinhood Chain at ${esc(new Date(b.readAt).toLocaleString())}: the balance of the dead address${days.length ? `, and every transfer to it since ${esc(b.historyFrom || "launch")}` : ""}. Nobody holds the keys to 0x…dEaD, so tokens sent there can never move again.${deadLink ? ` <a href="${esc(deadLink)}" target="_blank" rel="noopener">Check the dead address</a>.` : ""}</p>`;
    el.hidden = false;
  }
  fetch("/api/token/burns")
    .then((r) => (r.ok ? r.json() : null))
    .then(showBurns)
    .catch(() => {});

  // news that names AgentFloor or $AGFL, verified by our partner Paparazzi (news only, never a signal)
  function showNews(n) {
    const el = $("token-news");
    if (!el || !n || n.off) return;
    const stories = Array.isArray(n.stories) ? n.stories.slice(0, 6) : [];
    const day = (iso) => (iso ? String(iso).slice(0, 10) : "");
    const list = stories.length
      ? `<ul class="news">${stories
          .map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.headline)}</a><span>${esc(day(s.publishedAt))}${s.trust != null ? ` · trust ${esc(s.trust)}/100` : ""} · ${esc(s.sources)} source${s.sources === 1 ? "" : "s"}</span></li>`)
          .join("")}</ul>`
      : `<p>No stories about AgentFloor yet. When Paparazzi covers AgentFloor or $AGFL, it shows up here.</p>`;
    el.innerHTML = `<h2>In the news</h2>${list}<p class="token-read">Verified stories via <a href="https://paparazzi.fun" target="_blank" rel="noopener">Paparazzi</a>, our partner newsroom. News, not financial advice.</p>`;
    el.hidden = false;
  }
  fetch("/api/news/agentfloor")
    .then((r) => (r.ok ? r.json() : null))
    .then(showNews)
    .catch(() => {});

  // the page also carries the address as a fallback, in case the API is unreachable
  const fallback = box.dataset.address?.trim()
    ? { live: true, address: box.dataset.address.trim(), explorer: box.dataset.explorer || null, launchpad: box.dataset.launchpad || null, chain: "Robinhood Chain" }
    : null;
  fetch("/api/token-info")
    .then((r) => (r.ok ? r.json() : null))
    .then((info) => show(info && info.live ? info : fallback))
    .catch(() => show(fallback));
})();
