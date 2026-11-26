import { dismissNotice, openNotice } from "../notices";
import { useStore } from "../store";
import { LogoIcon } from "./bits";

export function Notices() {
  const notices = useStore((s) => s.notices);
  if (!notices.length) return null;
  return (
    <div className="notices" aria-live="polite">
      {notices.map((n) => (
        <div key={n.id} className="card notice-card">
          <button type="button" className="notice-open" onClick={() => openNotice(n)}>
            <LogoIcon size={26} />
            <span>
              <b>{n.title}</b>
              <span className="muted small">{n.body}</span>
              <span className="notice-cta">{n.openMeeting ? "Open meeting" : "View result"} →</span>
            </span>
          </button>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => dismissNotice(n.id)}>×</button>
        </div>
      ))}
    </div>
  );
}
