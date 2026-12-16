// "Your result is ready" notifications: in-app cards, a tab-title badge and (optional) desktop notifications.
import { useStore } from "./store";

export interface Notice {
  id: string;
  title: string;
  body: string;
  resultId?: string;
  /** Opens the minimized meeting recorder instead of a result. */
  openMeeting?: boolean;
  /** Opens something else (a panel) instead. */
  onOpen?: () => void;
}

const BASE_TITLE = document.title;
let unread = 0;

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    unread = 0;
    document.title = BASE_TITLE;
  }
});

export function openNotice(n: Notice) {
  if (n.resultId) {
    useStore.setState({ currentResultId: n.resultId, tab: "result", sheetOpen: true });
  }
  n.onOpen?.();
  if (n.openMeeting) {
    useStore.setState((s) => (s.meeting ? { meeting: { ...s.meeting, minimized: false } } : {}));
  }
  dismissNotice(n.id);
}

export function dismissNotice(id: string) {
  useStore.setState((s) => ({ notices: s.notices.filter((x) => x.id !== id) }));
}

export function notify(n: Omit<Notice, "id">) {
  const notice: Notice = { ...n, id: crypto.randomUUID() };
  useStore.setState((s) => ({ notices: [notice, ...s.notices].slice(0, 4) }));
  window.setTimeout(() => dismissNotice(notice.id), 15000);

  if (document.hidden) {
    unread++;
    document.title = `(${unread}) ${BASE_TITLE}`;
    if (desktopNotificationsOn()) {
      try {
        const sys = new Notification(`AgentFloor: ${n.title}`, { body: n.body, icon: "/favicon.svg", tag: notice.id });
        sys.onclick = () => {
          window.focus();
          openNotice(notice);
          sys.close();
        };
      } catch {
        // installed apps on Android only allow notifications from the service worker
        void navigator.serviceWorker?.getRegistration().then((reg) => reg?.showNotification(`AgentFloor: ${n.title}`, { body: n.body, icon: "/icon-192.png", tag: notice.id }));
      }
    }
  }
}

const PREF = "agentfloor.desktopNotify";

export function desktopNotificationsSupported(): boolean {
  return typeof Notification !== "undefined";
}

export function desktopNotificationsOn(): boolean {
  return desktopNotificationsSupported() && Notification.permission === "granted" && localStorage.getItem(PREF) === "1";
}

export async function setDesktopNotifications(on: boolean): Promise<boolean> {
  if (!desktopNotificationsSupported()) return false;
  if (!on) {
    localStorage.setItem(PREF, "0");
    return false;
  }
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  localStorage.setItem(PREF, perm === "granted" ? "1" : "0");
  return perm === "granted";
}
