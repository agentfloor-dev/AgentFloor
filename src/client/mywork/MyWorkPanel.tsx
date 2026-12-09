import { useEffect, useMemo, useState } from "react";
import { MY_WORK_MAX, myWork, useMyWork } from "./mywork";

const when = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  const y = new Date(Date.now() - 86400_000);
  if (d.toDateString() === today.toDateString()) return `today ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  if (d.toDateString() === y.toDateString()) return "yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
};
const mb = (n: number) => (n < 1_000_000 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1_000_000).toFixed(n < 10_000_000 ? 1 : 0)} MB`);

/** Everything you made, kept in this browser: open one again, or delete it. */
export function MyWorkPanel() {
  const { open, items, ready, usage } = useMyWork();
  const [kind, setKind] = useState("all");
  const [q, setQ] = useState("");
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && myWork.close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  const kinds = useMemo(() => {
    const n = new Map<string, number>();
    for (const it of items) n.set(it.kind, (n.get(it.kind) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);
  if (!open) return null;
  const needle = q.trim().toLowerCase();
  const shown = items.filter((it) => (kind === "all" || it.kind === kind) && (!needle || it.title.toLowerCase().includes(needle)));
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && myWork.close()}>
      <section className="card modal mywork-modal" role="dialog" aria-modal="true" aria-label="My work">
        <header className="modal-head">
          <div>
            <h2>My work</h2>
            <p className="muted small">Everything you make is kept in this browser, so closing the tab doesn't lose it. Nothing is uploaded. The newest {MY_WORK_MAX} are kept.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={myWork.close}>×</button>
        </header>
        <div className="modal-body">
          {!ready && <p className="muted">Opening…</p>}
          {ready && !items.length && (
            <div className="mw-empty">
              <p><b>Nothing here yet.</b></p>
              <p className="muted small">Give the team a task. The website, game, poster or kit they make is kept here, ready to open next time.</p>
            </div>
          )}
          {items.length > 0 && (
            <>
              <div className="mw-tools">
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title" aria-label="Search your work" />
                <div className="mw-kinds" role="tablist" aria-label="What kind">
                  <button type="button" role="tab" aria-selected={kind === "all"} className={kind === "all" ? "on" : ""} onClick={() => setKind("all")}>All {items.length}</button>
                  {kinds.map(([k, n]) => (
                    <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k} {n}</button>
                  ))}
                </div>
              </div>
              <ul className="mw-list">
                {shown.map((it) => (
                  <li key={it.id}>
                    <span className="mw-kind">{it.kind}</span>
                    <button type="button" className="mw-title" onClick={() => void myWork.show(it.id)} title="Open it again">
                      <b>{it.title}</b>
                      <span className="muted small">{when(it.createdAt)}{it.url ? " · published" : ""}</span>
                    </button>
                    {it.url && <a className="btn small ghost" href={it.url} target="_blank" rel="noopener">Live page</a>}
                    <button type="button" className="btn small" onClick={() => void myWork.show(it.id)}>Open</button>
                    <button type="button" className="link-btn small mw-del" onClick={() => confirm(`Delete “${it.title}” from My work? A copy may still be in Files.`) && void myWork.remove(it.id)} aria-label={`Delete ${it.title}`}>
                      Delete
                    </button>
                  </li>
                ))}
                {!shown.length && <li className="muted small">Nothing matches.</li>}
              </ul>
              {usage != null && <p className="muted small mw-usage">Using about {mb(usage)} of this browser's storage. Clearing the browser's site data removes it.</p>}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
