import { useEffect, useRef, useState } from "react";
import { hireNameOk, hireSchema, HIRE_LIMITS } from "../../shared/hires";
import { parseTeamFile, teamFileJson } from "../../shared/trust";
import { BUILT_IN_RECIPES, loadRecipes, saveRecipe } from "../recipes";
import { downloadBlob } from "../meeting/docx";
import { HIRE_IDS, TEAM_BY_ID, type Employee, type HairStyle, type HireId } from "../../shared/team";
import { drawCharacter } from "../office/draw";
import { hiresUi, useHires, type HireLook, type HireSpec } from "../hires/hires";
import { actions } from "../store";

const SHIRTS = ["#2F5BEA", "#DB2777", "#059669", "#D97706", "#7C3AED", "#0EA5E9", "#DC2626", "#334155"];
const HAIRS = ["#141414", "#3B2416", "#6B4423", "#B5651D", "#E3C58F", "#9CA3AF"];
const SKINS = ["#F6D7C1", "#EBC2A0", "#D9A87E", "#C68B5E", "#A86B47", "#7A4B2E"];
const STYLES: HairStyle[] = ["short", "bob", "long", "bun", "ponytail", "curly", "spiky", "bald"];
const IDEAS: { role: string; skills: string }[] = [
  { role: "Customer Researcher", skills: "Interview questions, survey design, summarising customer feedback into themes, and turning what customers say into clear next steps." },
  { role: "Copy Editor", skills: "Tightening drafts, fixing grammar and tone, consistent style, clear headlines, and cutting anything that doesn't earn its place." },
  { role: "Grant Writer", skills: "Grant proposals, project summaries, budgets in plain words, impact statements and tailoring an application to the funder's criteria." },
  { role: "Study Coach", skills: "Study plans, explaining hard topics simply, practice questions with answers, and breaking big goals into weekly steps." },
];

const blank = (id: HireId): HireSpec => ({ id, name: "", role: "", skills: "", look: { shirt: SHIRTS[0], hair: HAIRS[1], hairStyle: "short", skin: SKINS[1] }, hiredAt: Date.now() });

function Preview({ look, name }: { look: HireLook; name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const k = 3, dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 64 * k * dpr;
    cv.height = 80 * k * dpr;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    ctx.clearRect(0, 0, 64, 80);
    ctx.fillStyle = "rgba(15,23,42,.1)";
    ctx.beginPath();
    ctx.ellipse(32, 74, 13, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    const e = {
      id: "hire1",
      name: name || "New hire",
      shirt: look.shirt,
      hair: look.hair,
      hairStyle: look.hairStyle,
      skin: look.skin,
      look: { pants: "#1F2937", shoes: "#111827", build: "regular", ...(look.glasses ? { glasses: look.glasses } : {}), ...(look.beard ? { beard: look.beard, beardStyle: "trim" } : {}) },
    } as unknown as Employee;
    drawCharacter(ctx, 32, 74, e, { facing: "+x", sitting: false, walkPhase: 0, working: false, t: 0, jump: 0 });
  }, [look, name]);
  return <canvas ref={ref} className="hire-preview" style={{ width: 64 * 3, height: 80 * 3 }} aria-hidden="true" />;
}

function Swatches({ colors, value, onPick, label }: { colors: string[]; value: string; onPick: (c: string) => void; label: string }) {
  return (
    <div className="hire-sw" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={c} style={{ background: c }} onClick={() => onPick(c)} />
      ))}
    </div>
  );
}

/** Design an employee: name, role, skills and look. They get a desk and join the team. */
export function HirePanel() {
  const { open, editing, list } = useHires();
  const [d, setD] = useState<HireSpec | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setError("");
    if (editing && editing !== "new") setD(list.find((h) => h.id === editing) ?? null);
    else if (editing === "new") {
      const slot = hiresUi.freeSlot();
      const draft = useHires.getState().draft;
      setD(slot ? { ...blank(slot), ...(draft ?? {}) } : null);
      if (draft) useHires.setState({ draft: null });
    } else setD(null);
  }, [open, editing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const setLook = (p: Partial<HireLook>) => d && setD({ ...d, look: { ...d.look, ...p } });
  const save = () => {
    if (!d) return;
    const others = list.filter((h) => h.id !== d.id).map((h) => h.name.toLowerCase());
    const v = hireSchema.safeParse({ id: d.id, name: d.name, role: d.role, skills: d.skills });
    if (!v.success) return setError(v.error.issues[0]?.path[0] === "name" ? "Pick a first name (2–20 letters) that isn't already on the team." : v.error.issues[0]?.path[0] === "role" ? "Give them a role, e.g. Copy Editor." : "Describe their skills in a sentence or two (at least 10 characters).");
    if (others.includes(d.name.trim().toLowerCase())) return setError("You already hired someone with that name.");
    const isNew = !list.some((h) => h.id === d.id);
    hiresUi.save({ ...d, ...v.data });
    actions.toast(isNew ? `${v.data.name} joined the team. Their desk is in the business wing, and Jason can give them work.` : `${v.data.name} is updated.`);
    hiresUi.open(null);
  };
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && hiresUi.close()}>
      <section className="card modal hire-modal" role="dialog" aria-modal="true" aria-label="Hire your own">
        <header className="modal-head">
          <div>
            <h2>Hire your own</h2>
            <p className="muted small">Design up to {HIRE_IDS.length} employees. They sit in the business wing, Jason brings them into tasks that fit, and you can chat with them. Saved in this browser.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={hiresUi.close}>×</button>
        </header>
        <div className="modal-body">
          {!d ? (
            <>
              {list.length > 0 && (
                <ul className="hire-list">
                  {list.map((h) => (
                    <li key={h.id}>
                      <div>
                        <b>{h.name}</b> <span className="muted small">· {h.role}</span>
                        <p className="small muted">{h.skills}</p>
                      </div>
                      <div className="result-actions">
                        <button type="button" className="btn small" onClick={() => hiresUi.open(h.id)}>Edit</button>
                        <button
                          type="button"
                          className="btn small danger"
                          onClick={() => {
                            hiresUi.remove(h.id);
                            actions.toast(`${h.name} packed up their desk.`);
                          }}
                        >
                          Let go
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {hiresUi.freeSlot() ? (
                <button type="button" className="btn primary" onClick={() => hiresUi.open("new")}>+ Hire someone</button>
              ) : (
                <p className="muted small">All {HIRE_IDS.length} desks are taken. Let someone go to hire someone new.</p>
              )}
              <TeamFileBox />
            </>
          ) : (
            <div className="hire-form">
              <div className="hire-look">
                <Preview look={d.look} name={d.name} />
                <span className="av-label">Shirt</span>
                <Swatches label="Shirt colour" colors={SHIRTS} value={d.look.shirt} onPick={(c) => setLook({ shirt: c })} />
                <span className="av-label">Hair</span>
                <Swatches label="Hair colour" colors={HAIRS} value={d.look.hair} onPick={(c) => setLook({ hair: c })} />
                <select value={d.look.hairStyle} onChange={(e) => setLook({ hairStyle: e.target.value as HairStyle })} aria-label="Hair style">
                  {STYLES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <span className="av-label">Skin</span>
                <Swatches label="Skin tone" colors={SKINS} value={d.look.skin} onPick={(c) => setLook({ skin: c })} />
                <div className="hire-toggles">
                  <select value={d.look.glasses ?? ""} onChange={(e) => setLook({ glasses: (e.target.value || undefined) as HireLook["glasses"] })} aria-label="Glasses">
                    <option value="">No glasses</option>
                    <option value="round">Round glasses</option>
                    <option value="square">Square glasses</option>
                  </select>
                  <label className="check small">
                    <input type="checkbox" checked={!!d.look.beard} onChange={(e) => setLook({ beard: e.target.checked ? d.look.hair : undefined })} /> Beard
                  </label>
                </div>
              </div>
              <div className="hire-fields">
                <label className="small">
                  First name
                  <input value={d.name} maxLength={HIRE_LIMITS.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="e.g. Nora" autoFocus />
                </label>
                <label className="small">
                  Role
                  <input value={d.role} maxLength={HIRE_LIMITS.role} onChange={(e) => setD({ ...d, role: e.target.value })} placeholder="e.g. Copy Editor" />
                </label>
                <label className="small">
                  What they're good at
                  <textarea rows={4} value={d.skills} maxLength={HIRE_LIMITS.skills} onChange={(e) => setD({ ...d, skills: e.target.value })} placeholder="The work they do, how they like to do it, and what they deliver." />
                </label>
                <div className="launch-chips">
                  {IDEAS.map((i) => (
                    <button key={i.role} type="button" className="btn small ghost" onClick={() => setD({ ...d, role: i.role, skills: i.skills })}>
                      {i.role}
                    </button>
                  ))}
                </div>
                {error && <p className="notice small">{error}</p>}
                <p className="muted small">They follow the office rules like everyone else: honest, safe, and in the language you write in.</p>
                <div className="result-actions">
                  <button type="button" className="btn primary" onClick={save}>{list.some((h) => h.id === d.id) ? "Save" : `Hire ${d.name.trim() || "them"}`}</button>
                  <button type="button" className="btn" onClick={() => hiresUi.open(null)}>Back</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

/** For the profile card: is this one of your hires? */
export const isCustom = (id: string) => !!TEAM_BY_ID[id as HireId]?.custom;

/** A team from a single file: AgentFloor's team JSON, an Agent Studio agent file, or Markdown (one "## Name: Role" per person). */
function TeamFileBox() {
  const input = useRef<HTMLInputElement>(null);
  const list = useHires((s) => s.list);
  const load = async (f: File) => {
    if (f.size > 200_000) return actions.toast("That file is too big for a team file (200 KB at most).");
    const t = parseTeamFile(await f.text());
    if (!t) return actions.toast("No one to hire in that file. Each person needs a name, a role and a line of skills.");
    let hired = 0;
    const skipped: string[] = [];
    for (const h of t.hires) {
      const slot = hiresUi.freeSlot();
      if (!slot || !hireNameOk(h.name)) {
        skipped.push(h.name);
        continue;
      }
      const look: HireLook = {
        shirt: h.look?.shirt ?? SHIRTS[(hired + 1) % SHIRTS.length],
        hair: h.look?.hair ?? HAIRS[(hired + 2) % HAIRS.length],
        hairStyle: (STYLES as string[]).includes(h.look?.hairStyle ?? "") ? (h.look!.hairStyle as HairStyle) : STYLES[hired % STYLES.length],
        skin: h.look?.skin ?? SKINS[(hired + 1) % SKINS.length],
      };
      const spec: HireSpec = { id: slot, name: h.name, role: h.role.slice(0, HIRE_LIMITS.role), skills: h.skills.slice(0, HIRE_LIMITS.skills), look, hiredAt: Date.now() };
      if (!hireSchema.safeParse({ id: spec.id, name: spec.name, role: spec.role, skills: spec.skills }).success) {
        skipped.push(h.name);
        continue;
      }
      hiresUi.save(spec);
      hired++;
    }
    for (const r of t.recipes) saveRecipe(r.name, r.task);
    const bits = [hired ? `${hired} hired` : "", t.recipes.length ? `${t.recipes.length} recipe${t.recipes.length > 1 ? "s" : ""} added` : "", skipped.length ? `skipped ${skipped.join(", ")} (no free desk, or the name is taken)` : ""].filter(Boolean);
    actions.toast(`${t.team ? `${t.team}: ` : ""}${bits.join(" · ") || "Nothing new to add."}`);
  };
  const exportFile = () => {
    const recipes = loadRecipes().filter((r) => !BUILT_IN_RECIPES.some((b) => b.id === r.id)).map((r) => ({ name: r.name, task: r.task }));
    const file = teamFileJson("My AgentFloor team", list.map((h) => ({ name: h.name, role: h.role, skills: h.skills, look: { shirt: h.look.shirt, hair: h.look.hair, hairStyle: h.look.hairStyle, skin: h.look.skin } })), recipes);
    downloadBlob(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }), "agentfloor-team.json");
  };
  return (
    <div className="team-file">
      <p className="muted small">
        <b>A team from one file.</b> Upload a team file (JSON, or Markdown with one “## Name: Role” per person and their skills under it), or an agent file from Agent Studio. Up to three people get desks; recipes in it are added too.
      </p>
      <div className="result-actions">
        <button type="button" className="btn small" onClick={() => input.current?.click()}>Upload a team file</button>
        <button type="button" className="btn small" disabled={!list.length} onClick={exportFile}>Download my team</button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".json,.md,.markdown,.txt,application/json,text/markdown,text/plain"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void load(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}
