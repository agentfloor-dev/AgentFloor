// Invisible Turnstile check. A token is fetched just before an action that uses quota; the widget
// only becomes visible if Cloudflare wants an interactive check. No-op when not configured.
interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  execute(id: string): void;
  reset(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let config: Promise<{ turnstileSiteKey: string | null; owner: boolean }> | null = null;
function getConfig() {
  config ??= fetch("/api/config", { headers: ownerHeader() })
    .then((r) => r.json() as Promise<{ turnstileSiteKey: string | null; owner: boolean }>)
    .catch(() => ({ turnstileSiteKey: null, owner: false }));
  return config;
}
function ownerHeader(): Record<string, string> {
  try {
    const t = localStorage.getItem("agentfloor.owner");
    return t ? { "X-Owner-Token": t } : {};
  } catch {
    return {};
  }
}

let script: Promise<TurnstileApi> | null = null;
function loadScript(): Promise<TurnstileApi> {
  script ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile missing")));
    s.onerror = () => reject(new Error("Couldn't load the human check."));
    document.head.appendChild(s);
  });
  return script;
}

let widget: { id: string; el: HTMLElement; ts: TurnstileApi } | null = null;
let waiting: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null;
let queue = Promise.resolve<unknown>(null);

/** A fresh one-time token, or null when the check isn't needed. */
export function humanToken(action: string): Promise<string | null> {
  const run = async (): Promise<string | null> => {
    const cfg = await getConfig();
    if (!cfg.turnstileSiteKey || cfg.owner) return null;
    const ts = await loadScript();
    if (!widget) {
      const el = document.createElement("div");
      el.className = "turnstile-box";
      document.body.appendChild(el);
      const id = ts.render(el, {
        sitekey: cfg.turnstileSiteKey,
        appearance: "interaction-only",
        execution: "execute",
        callback: (t: string) => {
          el.classList.remove("show");
          waiting?.resolve(t);
          waiting = null;
        },
        "error-callback": () => {
          waiting?.reject(new Error("The human check failed. Please try again."));
          waiting = null;
        },
        "before-interactive-callback": () => el.classList.add("show"),
        "after-interactive-callback": () => el.classList.remove("show"),
      });
      widget = { id, el, ts };
    }
    const w = widget;
    return new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        waiting = null;
        reject(new Error("The human check took too long. Please try again."));
      }, 45_000);
      waiting = {
        resolve: (t) => {
          window.clearTimeout(timer);
          resolve(t);
        },
        reject: (e) => {
          window.clearTimeout(timer);
          reject(e);
        },
      };
      w.ts.reset(w.id);
      w.ts.execute(w.id);
      void action;
    });
  };
  const p = queue.then(run, run);
  queue = p.catch(() => null);
  return p;
}
