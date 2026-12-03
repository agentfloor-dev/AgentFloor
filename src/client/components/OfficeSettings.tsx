import { nextEvent, OFFICE_EVENTS } from "../office/events";
import { isWinterSeason } from "../office/ambience";
import { useEffect, useRef, useState } from "react";
import { TrustSettings } from "./TrustSettings";
import { officeUi, readLogo, THEMES, useOfficeLook, type OfficeLook } from "../office/theme";
import { actions } from "../store";
import { arrangeUi } from "../office/arrange";

/** "Make it your office": a name and a logo on the meeting room screen, and the floor's colours. */
export function OfficeSettings() {
  const look = useOfficeLook();
  const [d, setD] = useState<OfficeLook>({ name: look.name, logo: look.logo, theme: look.theme, autoNight: look.autoNight, seasonal: look.seasonal, events: look.events });
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (look.open) setD({ name: look.name, logo: look.logo, theme: look.theme, autoNight: look.autoNight, seasonal: look.seasonal, events: look.events });
  }, [look.open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!look.open) return null;
  const save = () => {
    officeUi.save({ ...d, name: d.name.replace(/\s+/g, " ").trim().slice(0, 28) });
    officeUi.close();
    actions.toast("Your office is updated. Look at the meeting room screen.");
  };
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && officeUi.close()}>
      <section className="card modal office-modal" role="dialog" aria-modal="true" aria-label="Your office">
        <header className="modal-head">
          <div>
            <h2>Make it your office</h2>
            <p className="muted small">Your name and logo go on the meeting room screen. Saved in this browser only.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={officeUi.close}>
            ×
          </button>
        </header>
        <div className="modal-body office-body">
          <label className="av-row">
            <span className="av-label">Office name</span>
            <input value={d.name} maxLength={28} placeholder="e.g. Sunrise Bakery HQ" onChange={(e) => setD({ ...d, name: e.target.value })} />
          </label>
          <div className="av-row">
            <span className="av-label">Logo</span>
            <div className="logo-row">
              {d.logo ? <img className="logo-preview" src={d.logo} alt="Your logo" /> : <span className="logo-empty muted small">No logo</span>}
              <button type="button" className="btn small" onClick={() => file.current?.click()}>
                {d.logo ? "Change logo" : "Upload logo"}
              </button>
              {d.logo && (
                <button type="button" className="btn small ghost" onClick={() => setD({ ...d, logo: null })}>
                  Remove
                </button>
              )}
              <input
                ref={file}
                type="file"
                hidden
                accept=".png,.jpg,.jpeg,.webp,.svg"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    setD({ ...d, logo: await readLogo(f) });
                  } catch {
                    actions.toast("That image couldn't be read. Try a PNG or JPG.");
                  }
                }}
              />
            </div>
          </div>
          <div className="av-row">
            <span className="av-label">Floor</span>
            <div className="theme-row" role="radiogroup" aria-label="Floor">
              {THEMES.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={d.theme === t.id} className="theme-card" onClick={() => setD({ ...d, theme: t.id })}>
                  <span className="sw" style={{ background: t.swatch }} />
                  {t.name}
                </button>
              ))}
            </div>
          </div>
          <div className="av-row">
            <span className="av-label">Office life</span>
            <div className="office-life">
              <label className="check small">
                <input type="checkbox" checked={d.autoNight} onChange={(e) => setD({ ...d, autoNight: e.target.checked })} /> Evenings get dark on your clock (lamps and screens light up)
              </label>
              <label className="check small">
                <input type="checkbox" checked={d.seasonal} onChange={(e) => setD({ ...d, seasonal: e.target.checked })} /> Winter decor in December (snow outside, a tree in the lobby)
              </label>
              <label className="check small">
                <input type="checkbox" checked={d.events} onChange={(e) => setD({ ...d, events: e.target.checked })} /> <span className="ol-text">Office events once an hour (pizza, a power cut, Biscuit's zoomies…), the same minute for everyone watching. <NextEvent /></span>
              </label>
            </div>
          </div>
          <TrustSettings />
        </div>
        <div className="arrange-cta">
          <div>
            <b>Arrange your office</b>
            <span className="muted small">Place plants, lamps, shelves, rugs and bean bags, then share a link to it. The desks stay where the team needs them.</span>
          </div>
          <button type="button" className="btn small primary" onClick={() => { officeUi.close(); arrangeUi.edit(true); }}>Arrange</button>
        </div>
        <footer className="avatar-foot">
          <button type="button" className="btn small ghost" onClick={() => setD({ name: "", logo: null, theme: "classic", autoNight: true, seasonal: true, events: true })}>
            Reset
          </button>
          <button type="button" className="btn small primary" onClick={save}>
            Save
          </button>
        </footer>
      </section>
    </div>
  );
}

/** "Next: Pizza's here in 23 min" */
function NextEvent() {
  const e = nextEvent(Date.now(), isWinterSeason());
  const m = Math.max(1, Math.round((e.at - Date.now()) / 60_000));
  return (
    <span className="muted">
      Next: {OFFICE_EVENTS[e.id].title.toLowerCase()} in {m} min.
    </span>
  );
}
