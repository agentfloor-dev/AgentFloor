import { useEffect, useRef, useState } from "react";
import { avatarUi, useAvatar } from "../avatar/avatar";
import { drawCharacter } from "../office/draw";
import type { Facing } from "../office/layout";
import { AV_COLORS, AV_GLASSES, AV_HAIRS, AV_OUTFITS, AV_SKINS, AV_STYLES, HOLDER_OUTFITS, avatarEmployee, cleanName, randomAvatar, type AvatarSpec } from "../office/visitors";
import { holderUi, useHolder } from "../holder/holder";
import { actions } from "../store";

const STYLE_LABEL: Record<string, string> = { short: "Short", bob: "Bob", long: "Long", bun: "Bun", spiky: "Spiky", curly: "Curly", ponytail: "Ponytail", bald: "Bald" };
const OUTFIT_LABEL: Record<string, string> = { tee: "T-shirt", hoodie: "Hoodie", cardigan: "Cardigan", suit: "Navy suit", tux: "Tuxedo", velvet: "Velvet" };
const GLASSES_LABEL: Record<string, string> = { none: "None", round: "Round", square: "Square" };
const FACINGS: Facing[] = ["+y", "+x", "-y", "-x"];

function Preview({ spec, tier }: { spec: AvatarSpec; tier: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = 150 * dpr;
    cv.height = 180 * dpr;
    const ctx = cv.getContext("2d")!;
    const e = avatarEmployee("preview", spec, tier);
    let raf = 0;
    const start = performance.now();
    const tick = (ts: number) => {
      const t = (ts - start) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, 150, 180);
      ctx.fillStyle = "rgba(47,91,234,0.12)";
      ctx.beginPath();
      ctx.ellipse(75, 158, 40, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(75, 158);
      ctx.scale(1.95, 1.95);
      drawCharacter(ctx, 0, 0, e, { facing: FACINGS[turn % 4], sitting: false, walkPhase: 0, working: false, t, jump: 0 });
      ctx.restore();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [spec, turn, tier]);
  return (
    <div className="avatar-preview">
      <canvas ref={ref} style={{ width: 150, height: 180 }} aria-label="Your avatar" role="img" />
      <button type="button" className="btn small ghost" onClick={() => setTurn((n) => n + 1)}>
        Turn around
      </button>
    </div>
  );
}

function Swatches({ label, list, value, onPick }: { label: string; list: readonly string[]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="av-row">
      <span className="av-label">{label}</span>
      <div className="av-swatches" role="radiogroup" aria-label={label}>
        {list.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={c} className="av-swatch" style={{ background: c }} onClick={() => onPick(c)} />
        ))}
      </div>
    </div>
  );
}

function Choices({ label, list, names, value, onPick }: { label: string; list: readonly string[]; names: Record<string, string>; value: string; onPick: (v: string) => void }) {
  return (
    <div className="av-row">
      <span className="av-label">{label}</span>
      <div className="av-choices" role="radiogroup" aria-label={label}>
        {list.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className="av-choice" onClick={() => onPick(v)}>
            {names[v] ?? v}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AvatarEditor() {
  const open = useAvatar((s) => s.open);
  const current = useAvatar((s) => s.spec);
  const tier = useHolder((s) => s.status?.tier ?? 0);
  const [d, setD] = useState<AvatarSpec>(() => avatarUi.draft());
  useEffect(() => {
    if (open) setD(avatarUi.draft());
  }, [open]);
  if (!open) return null;
  const set = <K extends keyof AvatarSpec>(k: K, v: AvatarSpec[K]) => setD((x) => ({ ...x, [k]: v }));
  const close = () => avatarUi.close();
  const save = () => {
    avatarUi.save({ ...d, name: cleanName(d.name) });
    if (!current) actions.toast("You're in the office. Click the floor to walk there.");
    close();
  };
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && close()}>
      <section className="card modal avatar-modal" role="dialog" aria-modal="true" aria-label="Your avatar">
        <header className="modal-head">
          <div>
            <h2>{current ? "Your avatar" : "Step into the office"}</h2>
            <p className="muted small">Pick a look and walk around the floor. Saved in this browser only.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        <div className="modal-body avatar-body">
          <Preview spec={d} tier={tier} />
          <div className="av-fields">
            <label className="av-row">
              <span className="av-label">Name</span>
              <input value={d.name} maxLength={16} placeholder="Visitor" onChange={(e) => set("name", e.target.value)} />
            </label>
            <p className="muted small av-note">Other visitors see this name above your head. Leave it empty to stay "Visitor".</p>
            <Choices label="Hair" list={AV_STYLES} names={STYLE_LABEL} value={d.hairStyle} onPick={(v) => set("hairStyle", v as AvatarSpec["hairStyle"])} />
            <Swatches label="Hair colour" list={AV_HAIRS} value={d.hair} onPick={(v) => set("hair", v)} />
            <Swatches label="Skin" list={AV_SKINS} value={d.skin} onPick={(v) => set("skin", v)} />
            <Choices label="Outfit" list={AV_OUTFITS} names={OUTFIT_LABEL} value={d.outfit} onPick={(v) => set("outfit", v as AvatarSpec["outfit"])} />
            <div className="av-row">
              <span className="av-label">Formal wear {tier > 0 ? "· holder perk" : "· $AGFL holders"}</span>
              <div className="av-choices" role="radiogroup" aria-label="Formal wear">
                {HOLDER_OUTFITS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={d.outfit === v}
                    className={`av-choice formal${tier > 0 ? "" : " locked"}`}
                    title={tier > 0 ? undefined : "Verify that you hold $AGFL to wear this"}
                    onClick={() => (tier > 0 ? set("outfit", v) : holderUi.open())}
                  >
                    {tier > 0 ? "" : "🔒 "}
                    {OUTFIT_LABEL[v]}
                  </button>
                ))}
              </div>
            </div>
            <Swatches label="Colour" list={AV_COLORS} value={d.color} onPick={(v) => set("color", v)} />
            <Choices label="Glasses" list={AV_GLASSES} names={GLASSES_LABEL} value={d.glasses} onPick={(v) => set("glasses", v as AvatarSpec["glasses"])} />
          </div>
        </div>
        <footer className="avatar-foot">
          <button type="button" className="btn small ghost" onClick={() => setD({ ...randomAvatar(), name: d.name })}>
            Surprise me
          </button>
          {current && (
            <button
              type="button"
              className="btn small ghost"
              onClick={() => {
                avatarUi.save(null);
                close();
              }}
            >
              Leave the office
            </button>
          )}
          <button type="button" className="btn small primary" onClick={save}>
            {current ? "Save" : "Step in"}
          </button>
        </footer>
      </section>
    </div>
  );
}
