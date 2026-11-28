import { useEffect, useState } from "react";
import { PROFILE_FIELDS, type BusinessProfile } from "../../shared/profile";
import { hasProfile, profileUi, useProfile } from "../profile/profile";
import { actions } from "../store";

/** "Your business": tell the team once, and every task starts from it. */
export function ProfilePanel() {
  const { open, profile, on } = useProfile();
  const [d, setD] = useState<BusinessProfile>(profile);
  useEffect(() => {
    if (open) setD(profile);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const save = () => {
    const clean: BusinessProfile = {};
    for (const f of PROFILE_FIELDS) {
      const v = (d[f.key] ?? "").replace(/\s+/g, " ").trim().slice(0, f.max);
      if (v) clean[f.key] = v;
    }
    profileUi.save(clean);
    profileUi.close();
    actions.toast(hasProfile(clean) ? "Saved. The team will use this on every task." : "Profile cleared.");
  };
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && profileUi.close()}>
      <section className="card modal profile-modal" role="dialog" aria-modal="true" aria-label="Your business">
        <header className="modal-head">
          <div>
            <h2>Your business</h2>
            <p className="muted small">Tell the team once. Jason and everyone on the floor use it on every task and chat. Saved in this browser only.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={profileUi.close}>
            ×
          </button>
        </header>
        <div className="modal-body pf-body">
          {PROFILE_FIELDS.map((f) => (
            <label key={f.key} className="av-row" htmlFor={`pf-${f.key}`}>
              <span className="av-label">{f.label}</span>
              {f.max > 150 ? (
                <textarea id={`pf-${f.key}`} rows={2} maxLength={f.max} placeholder={f.placeholder} value={d[f.key] ?? ""} onChange={(e) => setD({ ...d, [f.key]: e.target.value })} />
              ) : (
                <input id={`pf-${f.key}`} maxLength={f.max} placeholder={f.placeholder} value={d[f.key] ?? ""} onChange={(e) => setD({ ...d, [f.key]: e.target.value })} />
              )}
            </label>
          ))}
          <label className="pf-toggle">
            <input type="checkbox" checked={on} onChange={(e) => profileUi.setOn(e.target.checked)} />
            Use my business profile on tasks and chats
          </label>
          <p className="muted small">It is sent to the AI providers along with each task, like the task itself. Leave out anything private.</p>
        </div>
        <footer className="avatar-foot">
          <button type="button" className="btn small ghost" onClick={() => setD({})}>
            Clear
          </button>
          <button type="button" className="btn small primary" onClick={save}>
            Save
          </button>
        </footer>
      </section>
    </div>
  );
}

/** A small line under the task box: whether the profile is in use, and a way to edit it. */
export function ProfileHint() {
  const { profile, on } = useProfile();
  const filled = hasProfile(profile);
  return (
    <button type="button" className="link-btn small pf-hint" onClick={profileUi.open} title="Tell the team about your business once">
      {filled && on ? `🏷️ Using your profile: ${profile.name || "your business"}` : filled ? "🏷️ Profile off" : "🏷️ Tell the team about your business"}
    </button>
  );
}
