// Install AgentFloor as an app (PWA): the service worker, and the browser's install prompt.
import { create } from "zustand";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const useInstall = create<{ canInstall: boolean; installed: boolean; ios: boolean }>(() => ({
  canInstall: false,
  installed: typeof matchMedia !== "undefined" && matchMedia("(display-mode: standalone)").matches,
  ios: typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent),
}));
let deferred: InstallEvent | null = null;

export function startInstall() {
  if ("serviceWorker" in navigator && !import.meta.env.DEV) void navigator.serviceWorker.register("/sw.js").catch(() => {});
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    useInstall.setState({ canInstall: true });
  });
  addEventListener("appinstalled", () => useInstall.setState({ canInstall: false, installed: true }));
}

/** Show the browser's install prompt (Chrome, Edge, Android). Returns false where there is none (iOS). */
export async function installApp(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  useInstall.setState({ canInstall: false, installed: outcome === "accepted" });
  return true;
}
