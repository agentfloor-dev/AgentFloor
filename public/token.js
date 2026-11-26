// Fills in the official $AGFL contract address once it is set on the page, with a copy button.
(() => {
  const box = document.getElementById("token");
  if (!box) return;
  const address = box.dataset.address?.trim();
  if (!address) return;
  document.getElementById("token-status").textContent = "Live on Robinhood Chain.";
  document.getElementById("token-ca").textContent = address;
  const copy = document.getElementById("token-copy");
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    await navigator.clipboard.writeText(address);
    copy.textContent = "Copied";
    setTimeout(() => (copy.textContent = "Copy"), 1600);
  });
  const links = [];
  if (box.dataset.explorer) links.push(`<a href="${encodeURI(box.dataset.explorer)}" target="_blank" rel="noopener">View on the explorer</a>`);
  if (box.dataset.launchpad) links.push(`<a href="${encodeURI(box.dataset.launchpad)}" target="_blank" rel="noopener">Launch page</a>`);
  const el = document.getElementById("token-links");
  if (links.length) {
    el.innerHTML = links.join(" · ");
    el.hidden = false;
  }
})();
