import { useEffect } from "react";
import { projectsUi, useProjects } from "../projects/projects";
import { useStore } from "../store";
import { myWork } from "../mywork/mywork";

export function ProjectsPanel() {
  const { open, projects, planning } = useProjects();
  const running = useStore((s) => s.running);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && projectsUi.close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && projectsUi.close()}>
      <section className="card modal projects-modal" role="dialog" aria-modal="true" aria-label="Projects">
        <header className="modal-head">
          <div>
            <h2>Projects</h2>
            <p className="muted small">Pick “Project (step by step)” as the output and describe a bigger goal. Jason splits it into steps; each step builds on the last.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={projectsUi.close}>
            ×
          </button>
        </header>
        <div className="modal-body">
          {planning && <p className="notice small">Jason is planning your project…</p>}
          {!projects.length && !planning && <p className="muted">No projects yet.</p>}
          {projects.map((p) => {
            const next = p.steps.findIndex((s) => s.state !== "done");
            const done = p.steps.filter((s) => s.state === "done").length;
            return (
              <article key={p.id} className="project">
                <div className="project-head">
                  <div>
                    <h3>{p.title}</h3>
                    <p className="muted small">
                      {done} of {p.steps.length} steps done · {p.goal.length > 120 ? `${p.goal.slice(0, 119)}…` : p.goal}
                    </p>
                  </div>
                  <button type="button" className="link-btn small" onClick={() => confirm(`Delete “${p.title}”? Results stay in Files.`) && projectsUi.remove(p.id)}>
                    Delete
                  </button>
                </div>
                <ol className="psteps">
                  {p.steps.map((s, i) => (
                    <li key={i} className={`pstep ${s.state}`}>
                      <span className="dot" aria-hidden="true">{s.state === "done" ? "✓" : i + 1}</span>
                      <span className="pst-title">
                        <b>{s.title}</b>
                        <span className="muted small">{s.task.length > 140 ? `${s.task.slice(0, 139)}…` : s.task}</span>
                      </span>
                      {s.state === "done" && s.resultId ? (
                        <button type="button" className="btn small" onClick={() => { void myWork.show(s.resultId!); projectsUi.close(); }}>
                          Open
                        </button>
                      ) : s.state === "running" ? (
                        <span className="small muted">Working…</span>
                      ) : (
                        <button type="button" className={`btn small ${i === next ? "primary" : ""}`} disabled={running} onClick={() => void projectsUi.runStep(p.id, i)} title="Uses one task">
                          Run
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
