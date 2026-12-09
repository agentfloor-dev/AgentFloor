// Start a business: pick the parts (each on its desk's own daily allowance), watch every desk build its part,
// and the business kit at the end: every part to open, and one ZIP with all of it.
import { useEffect, useState } from "react";
import { BUSINESS_PARTS, PART_BY_ID, slugBiz, type BusinessPartId } from "../../shared/business";
import { TEAM_BY_ID } from "../../shared/team";
import { portrait } from "../chatapp/portrait";
import { downloadBlob } from "../meeting/docx";
import { pageHtml } from "../pages/pages";
import { profileUi, useProfile } from "../profile/profile";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { businessUi, leftFor, useBusiness } from "./business";

const name = (id: string) => TEAM_BY_ID[id as keyof typeof TEAM_BY_ID]?.name ?? id;

export function BusinessPanel() {
  const { open, setup, runs, active } = useBusiness();
  const quota = useStore((s) => s.quota);
  const running = useStore((s) => s.running);
  const [picked, setPicked] = useState<Set<BusinessPartId>>(new Set());
  useEffect(() => {
    if (setup !== null) setPicked(new Set(BUSINESS_PARTS.filter((p) => p.on && p.id !== "plan").map((p) => p.id)));
  }, [setup]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && businessUi.close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  const run = active ? runs.find((r) => r.id === active) : runs[0];
  const left = (id: BusinessPartId) => {
    void quota;
    const n = leftFor(id);
    return n === null ? "" : n > 0 ? `${n} left today` : "used today";
  };
  const toggle = (id: BusinessPartId) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && businessUi.close()}>
      <section className="card modal biz-modal" role="dialog" aria-modal="true" aria-label="Start a business">
        <header className="modal-head">
          <div>
            <h2>🏢 Start a business</h2>
            <p className="muted small">Jason writes the brief from your sentence, then every desk you pick builds its part, one after the other. Keep this tab open while they work.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={businessUi.close}>×</button>
        </header>
        <div className="modal-body">
          {setup !== null ? (
            <>
              <p className="biz-idea">“{setup}”</p>
              <p className="small muted">Pick the parts. Each one uses that desk's own daily allowance; the brief uses one of Jason's project plans.</p>
              <ul className="biz-parts">
                {BUSINESS_PARTS.map((p) => {
                  const on = p.id === "plan" || picked.has(p.id);
                  const l = left(p.id);
                  return (
                    <li key={p.id} className={on ? "on" : ""}>
                      <label>
                        <input type="checkbox" checked={on} disabled={p.id === "plan"} onChange={() => toggle(p.id)} />
                        <img src={portrait(p.by as never, 32)} width={32} height={32} alt="" />
                        <span><b>{p.label}</b><em>{name(p.by)} · {p.desk}</em></span>
                        {l && <small className={l === "used today" ? "neg" : ""}>{l}</small>}
                      </label>
                    </li>
                  );
                })}
              </ul>
              <div className="fin-bar">
                <button type="button" className="btn primary" disabled={running || !!active} onClick={() => void businessUi.start(setup, [...picked])}>Start: {picked.size + 1} parts</button>
                <button type="button" className="btn ghost" onClick={businessUi.cancelSetup}>Cancel</button>
              </div>
              <p className="muted small">It takes a few minutes a part. You can watch them work in the office, floor by floor. Results last for this visit, so download the ZIP at the end.</p>
            </>
          ) : run ? (
            <>
              <p className="biz-idea">{run.brief ? <><b>{run.brief.name}</b> · {run.brief.line}</> : `“${run.idea}”`}</p>
              <ol className="biz-steps">
                {run.parts.map((p) => {
                  const d = PART_BY_ID[p.id];
                  return (
                    <li key={p.id} className={p.state}>
                      <img src={portrait(d.by as never, 32)} width={32} height={32} alt="" />
                      <span><b>{d.label}</b><em>{name(d.by)} · {d.desk}</em>{p.note && <small>{p.note}</small>}</span>
                      <i className="biz-state">{p.state === "done" ? "Ready" : p.state === "running" ? "Working…" : p.state === "skipped" ? "Skipped" : "Waiting"}</i>
                      {p.resultId && <button type="button" className="link-btn small" onClick={() => { useStore.setState({ currentResultId: p.resultId!, tab: "result" }); businessUi.close(); }}>Open</button>}
                    </li>
                  );
                })}
              </ol>
              <div className="fin-bar">
                {active === run.id ? (
                  <button type="button" className="btn ghost small" onClick={businessUi.stop}>Stop after this part</button>
                ) : run.parts.some((p) => p.state === "todo" || (p.state === "skipped" && !p.note?.startsWith("Today"))) ? (
                  <button type="button" className="btn primary small" disabled={running} onClick={() => { update(run.id); void businessUi.go(run.id); }}>Continue</button>
                ) : run.kitId ? (
                  <button type="button" className="btn primary small" onClick={() => { useStore.setState({ currentResultId: run.kitId!, tab: "result" }); businessUi.close(); }}>Open the business kit</button>
                ) : null}
                {active !== run.id && <button type="button" className="link-btn small" onClick={() => businessUi.remove(run.id)}>Remove from this list</button>}
              </div>
            </>
          ) : (
            <p className="muted">Pick <b>Start a business (the whole office)</b> as the output, describe the business in a sentence and press <b>Give to the whole office</b>.</p>
          )}
        </div>
      </section>
    </div>
  );
}

/** Skipped parts that can try again go back to waiting. */
function update(id: string) {
  const s = useBusiness.getState();
  useBusiness.setState({ runs: s.runs.map((r) => (r.id === id ? { ...r, parts: r.parts.map((p) => (p.state === "skipped" && !p.note?.startsWith("Today") ? { ...p, state: "todo" as const, note: undefined } : p)) } : r)) });
}

type Biz = Extract<ResultExtra, { kind: "business" }>;

/** The business kit: every part, and one ZIP. */
export function BusinessExtras({ ex }: { r: Result; ex: Biz }) {
  const results = useStore((s) => s.results);
  const [busy, setBusy] = useState(false);
  const zip = async () => {
    setBusy(true);
    try {
      const { default: PizZip } = await import("pizzip");
      const z = new PizZip();
      const base = slugBiz(ex.brief.name);
      z.file("README.txt", `${ex.brief.name}: the business kit\n${ex.brief.line}\n\nMade at AgentFloor (agentfloor.works) from: "${ex.idea}"\nAI-generated: check prices, legal text and numbers before you use them.\n`);
      ex.parts.forEach((p, i) => {
        const r = results.find((x) => x.id === p.resultId);
        if (!r) return;
        const dir = `${i + 1}-${p.id}`;
        z.file(`${dir}/${slugBiz(r.title)}.md`, r.markdown);
        const e = r.extra;
        // the website with its hero picture in it (the stored HTML has a placeholder where it goes)
        if (e?.kind === "site") z.file(`${dir}/index.html`, pageHtml(r) ?? e.html);
        if (e?.kind === "images") e.images.forEach((img, k) => { const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(img.dataUrl); if (m) z.file(`${dir}/logo${k ? `-${k + 1}` : ""}.${m[1] === "jpeg" ? "jpg" : m[1]}`, m[2], { base64: true }); });
      });
      downloadBlob(z.generate({ type: "blob", mimeType: "application/zip" }) as Blob, `${base}-business-kit.zip`);
    } catch {
      actions.toast("Couldn't make the ZIP in this browser.");
    } finally {
      setBusy(false);
    }
  };
  const profileName = useProfile((s) => s.profile.name);
  const saveProfile = () => {
    const b = ex.brief;
    profileUi.save({
      name: b.name.slice(0, 80),
      what: b.what.slice(0, 300),
      audience: b.who.slice(0, 300),
      offer: b.offer.map((o) => `${o.item}${o.price ? ` (${o.price})` : ""}`).join(", ").slice(0, 400),
      tone: b.voice.slice(0, 200),
      location: b.where.slice(0, 120),
      notes: `Brand colors: ${b.colors.join(" and ")}.`,
    });
    actions.toast(`${b.name} is your business profile now: the whole team works from it.`);
  };
  const logo = ex.parts.map((p) => results.find((x) => x.id === p.resultId)).find((r) => r?.extra?.kind === "images");
  const logoUrl = logo?.extra?.kind === "images" ? logo.extra.images[0]?.dataUrl : null;
  return (
    <div className="doc-extras biz-kit">
      <div className="biz-head" style={{ background: `linear-gradient(135deg, ${ex.brief.colors[0]}, ${ex.brief.colors[0]}dd)` }}>
        {logoUrl && <img src={logoUrl} alt={`${ex.brief.name} logo`} />}
        <div>
          <b>{ex.brief.name}</b>
          <span>{ex.brief.line}</span>
        </div>
      </div>
      <ul className="biz-steps">
        {ex.parts.map((p) => {
          const d = PART_BY_ID[p.id];
          const r = results.find((x) => x.id === p.resultId);
          return (
            <li key={p.id} className={r ? "done" : "skipped"}>
              <img src={portrait(d.by as never, 32)} width={32} height={32} alt="" />
              <span><b>{d.label}</b><em>{name(d.by)} · {d.desk}</em>{!r && <small>{p.note ?? (p.resultId ? "Not in this browser any more." : "Not made.")}</small>}</span>
              {r && <button type="button" className="btn small" onClick={() => useStore.setState({ currentResultId: r.id })}>Open</button>}
            </li>
          );
        })}
      </ul>
      <div className="fin-bar">
        <button type="button" className="btn small primary" disabled={busy} onClick={() => void zip()}>{busy ? "Packing…" : "Download everything (.zip)"}</button>
        <button type="button" className="btn small ghost" onClick={businessUi.open}>The progress</button>
        {profileName !== ex.brief.name && (
          <button type="button" className="btn small" onClick={saveProfile} title="The whole team uses it with every task and chat from now on">
            Use as my business profile
          </button>
        )}
      </div>
      <p className="muted small">Each part keeps its own tools: open it for the store kit's feed, the website's publish button, the legal kit's signing, and the rest. Results stay in this browser for this visit, so download the ZIP to keep everything.</p>
    </div>
  );
}
