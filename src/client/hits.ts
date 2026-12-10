// Count one step for the private visitor counts (shared/hits.ts). Fire and forget: it never slows a page, never
// throws, and carries nothing but the step's name. `once` counts a step only once per browser tab.
import type { HitEvent } from "../shared/hits";
import { ownerToken } from "./api";

export function hit(e: HitEvent, once = false) {
  try {
    if (once) {
      const k = `agentfloor.hit.${e}`;
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1");
    }
    const owner = ownerToken();
    void fetch("/api/hit", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", ...(owner ? { "X-Owner-Token": owner } : {}) }, body: JSON.stringify({ e }) }).catch(() => {});
  } catch {
    /* counting never gets in the way */
  }
}
