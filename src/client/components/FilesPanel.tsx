import { useEffect, useMemo, useRef, useState } from "react";
import { FOLDER_LIMITS, fileRole, suggestMode, type FolderMode } from "../../shared/folder";
import { previewHtml } from "../../shared/site";
import { readAttachment, type Attachment } from "../docs/attach";
import { collect, type Collected } from "../files/collect";
import {
  baseName,
  canOpenLocal,
  displayPath,
  isLocal,
  join,
  list,
  MAX_FILE_BYTES,
  mkdir,
  mountLocal,
  mounts,
  move,
  parentOf,
  permission,
  persistStorage,
  read,
  remove,
  rename,
  usage,
  useFs,
  write,
  type FsEntry,
  type Mount,
} from "../files/fs";
import { filesUi, useFilesUi } from "../files/ui";
import { renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { services } from "../services";
import { actions, useStore } from "../store";

const ICON: [RegExp, string][] = [
  [/\.(md|txt|log)$/i, "📝"],
  [/\.(html?|css|scss|js|mjs|jsx|ts|tsx|json|py|rb|php|go|rs|java|c|cpp|cs|sh|sql|vue|svelte|ya?ml|xml)$/i, "🧩"],
  [/\.(png|jpe?g|webp|gif|svg)$/i, "🖼️"],
  [/\.(xlsx|csv|tsv)$/i, "📊"],
  [/\.(pdf)$/i, "📕"],
  [/\.(docx)$/i, "📘"],
  [/\.(pptx)$/i, "📙"],
  [/\.(zip)$/i, "🗜️"],
];
const fileIcon = (name: string) => ICON.find(([re]) => re.test(name))?.[1] ?? "📄";
const fmtBytes = (n = 0) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const SKIP_UPLOAD = /(^|\/)(node_modules|\.git|\.next|dist|__pycache__)(\/|$)|(^|\/)\.DS_Store$/;

async function uploadInto(dir: string, files: { file: File; rel: string }[]) {
  let n = 0;
  let skipped = 0;
  for (const { file, rel } of files.slice(0, 500)) {
    if (SKIP_UPLOAD.test(rel) || file.size > MAX_FILE_BYTES) {
      skipped++;
      continue;
    }
    const sub = rel.includes("/") ? join(dir, rel.slice(0, rel.lastIndexOf("/"))) : dir;
    await write(sub, baseName(rel), file, { overwrite: true });
    n++;
  }
  actions.toast(`Uploaded ${n} file${n === 1 ? "" : "s"}${skipped ? ` (${skipped} skipped: too large or build folders)` : ""}.`);
}

/** Files and folders dropped from the computer (folders read recursively). */
async function droppedFiles(dt: DataTransfer): Promise<{ file: File; rel: string }[]> {
  const out: { file: File; rel: string }[] = [];
  type Entry = { isFile: boolean; isDirectory: boolean; name: string; file?: (cb: (f: File) => void, err: () => void) => void; createReader?: () => { readEntries: (cb: (e: Entry[]) => void) => void } };
  const visit = async (entry: Entry, prefix: string): Promise<void> => {
    if (out.length > 500) return;
    if (entry.isFile && entry.file) {
      const f = await new Promise<File | null>((res) => entry.file!(res, () => res(null)));
      if (f) out.push({ file: f, rel: `${prefix}${entry.name}` });
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise<Entry[]>((res) => reader.readEntries(res));
        if (!batch.length) break;
        for (const e of batch) await visit(e, `${prefix}${entry.name}/`);
      }
    }
  };
  const items = [...dt.items].map((i) => (i as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.()).filter(Boolean) as Entry[];
  if (items.length) for (const e of items) await visit(e, "");
  else for (const f of [...dt.files]) out.push({ file: f, rel: f.name });
  return out;
}

// ---------------------------------------------------------------------------------------------
// Explorer tree

function TreeNode({ entry, depth, mount }: { entry: FsEntry; depth: number; mount?: Mount }) {
  const ui = useFilesUi();
  const version = useFs((s) => s.version);
  const [children, setChildren] = useState<FsEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [perm, setPerm] = useState<PermissionState | null>(null);
  const [over, setOver] = useState(false);
  const isDir = entry.kind === "dir";
  const open = isDir && ui.expanded.includes(entry.path);
  const selected = isDir ? ui.dir === entry.path : ui.active === entry.path;

  useEffect(() => {
    if (!mount) return;
    void permission(mount.id).then(setPerm);
  }, [mount, version]);

  useEffect(() => {
    if (!open || (mount && perm !== "granted")) return;
    let alive = true;
    list(entry.path)
      .then((c) => alive && (setChildren(c), setErr(null)))
      .catch((e: Error) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
  }, [open, entry.path, version, perm, mount]);

  const toggle = () => {
    if (!isDir) return filesUi.open(entry.path, true);
    useFilesUi.setState((s) => ({ dir: entry.path, expanded: open && s.dir === entry.path ? s.expanded.filter((p) => p !== entry.path) : [...new Set([...s.expanded, entry.path])] }));
  };
  const root = depth === 0;
  const workspaceItem = !isLocal(entry.path);

  const doRename = async () => {
    const n = prompt("New name", entry.name);
    if (!n || n === entry.name) return;
    try {
      const to = await rename(entry.path, n);
      filesUi.renamed(entry.path, to);
    } catch (e) {
      actions.toast((e as Error).message);
    }
  };
  const doDelete = async () => {
    const what = root && mount ? `Disconnect “${entry.name}”? Files on your computer stay where they are.` : `Delete “${entry.name}”${isDir ? " and everything in it" : ""}?`;
    if (!confirm(what)) return;
    await remove(entry.path);
    filesUi.removed(entry.path);
  };

  return (
    <li>
      <div
        className={`tree-row ${selected ? "sel" : ""} ${over ? "drop" : ""}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={!root && workspaceItem}
        onDragStart={(e) => e.dataTransfer.setData("application/x-agentfloor-path", entry.path)}
        onDragOver={(e) => {
          if (!isDir) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={async (e) => {
          if (!isDir) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          const from = e.dataTransfer.getData("application/x-agentfloor-path");
          try {
            if (from) {
              if (from !== entry.path && parentOf(from) !== entry.path) {
                const to = await move(from, entry.path);
                filesUi.renamed(from, to);
              }
            } else await uploadInto(entry.path, await droppedFiles(e.dataTransfer));
          } catch (err2) {
            actions.toast((err2 as Error).message);
          }
        }}
      >
        <button type="button" className="tree-main" onClick={toggle} onDoubleClick={() => !root && workspaceItem && void doRename()} title={displayPath(entry.path)}>
          <span className="tree-caret" aria-hidden="true">{isDir ? (open ? "▾" : "▸") : ""}</span>
          <span aria-hidden="true">{root ? (mount ? "💻" : "🗂️") : isDir ? (open ? "📂" : "📁") : fileIcon(entry.name)}</span>
          <span className="tree-name">{entry.name}</span>
          {!isDir && <span className="tree-size">{fmtBytes(entry.size)}</span>}
        </button>
        <span className="tree-actions">
          {isDir && (
            <button type="button" title="New folder" aria-label={`New folder in ${entry.name}`} onClick={async () => {
              const n = prompt("Folder name", "New folder");
              if (n) {
                const p = await mkdir(entry.path, n);
                filesUi.open(p);
              }
            }}>＋</button>
          )}
          <button type="button" title="Ask the team about this" aria-label={`Ask the team about ${entry.name}`} onClick={() => useFilesUi.setState({ ask: entry.path })}>🤝</button>
          {!isDir && (
            <button type="button" title="Download" aria-label={`Download ${entry.name}`} onClick={async () => downloadBlob(await read(entry.path), entry.name)}>⬇</button>
          )}
          {!root && workspaceItem && <button type="button" title="Rename" aria-label={`Rename ${entry.name}`} onClick={() => void doRename()}>✎</button>}
          {(!root || mount) && <button type="button" title={root ? "Disconnect folder" : "Delete"} aria-label={`Delete ${entry.name}`} onClick={() => void doDelete()}>🗑</button>}
        </span>
      </div>
      {mount && open && perm !== "granted" && (
        <div className="tree-note" style={{ paddingLeft: 26 }}>
          <button type="button" className="btn small" onClick={async () => setPerm(await permission(mount.id, true))}>Reconnect “{mount.name}”</button>
        </div>
      )}
      {err && open && <div className="tree-note muted small" style={{ paddingLeft: 26 + depth * 14 }}>{err}</div>}
      {open && children && (
        <ul>
          {children.map((c) => <TreeNode key={c.path} entry={c} depth={depth + 1} />)}
          {!children.length && <li className="tree-note muted small" style={{ paddingLeft: 26 + depth * 14 }}>Empty</li>}
        </ul>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// Viewers

const TEXT_RE = /\.(md|markdown|txt|log|html?|css|scss|less|js|mjs|cjs|jsx|ts|tsx|vue|svelte|json|ya?ml|toml|ini|xml|svg|py|rb|php|java|kt|swift|go|rs|c|h|cpp|hpp|cs|sh|bash|sql|graphql|csv|tsv|env|gitignore)$/i;
const IMG_RE = /\.(png|jpe?g|webp|gif|svg)$/i;

function useObjectUrl(blob: Blob | null) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

async function inlineSiblings(html: string, dir: string): Promise<string> {
  // previews of saved sites: relative images (e.g. assets/hero.jpg) become data URLs
  const srcs = [...new Set([...html.matchAll(/\bsrc\s*=\s*["']([^"':]+\.(?:png|jpe?g|webp|gif|svg))["']/gi)].map((m) => m[1]))].slice(0, 12);
  let out = html;
  for (const s of srcs) {
    try {
      const blob = await read(join(dir, s.replace(/^\.\//, "")));
      const url = await new Promise<string>((res) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result));
        fr.readAsDataURL(blob);
      });
      out = out.split(s).join(url);
    } catch {
      /* missing file: leave it */
    }
  }
  return out;
}

function TextView({ path, blob }: { path: string; blob: Blob }) {
  const [text, setText] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<"code" | "preview">(/\.(md|markdown|html?)$/i.test(path) ? "preview" : "code");
  const [html, setHtml] = useState<string | null>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const isHtml = /\.html?$/i.test(path);
  const isMd = /\.(md|markdown)$/i.test(path);
  useEffect(() => {
    void blob.text().then((t) => {
      setText(t);
      setDraft(t);
    });
  }, [blob]);
  useEffect(() => {
    if (!isHtml || mode !== "preview" || text === null) return;
    void inlineSiblings(draft, parentOf(path)).then((h) => setHtml(previewHtml(h)));
  }, [isHtml, mode, draft, path, text]);
  if (text === null) return <p className="muted small pad">Opening…</p>;
  const dirty = draft !== text;
  const save = async () => {
    await write(parentOf(path), baseName(path), new Blob([draft], { type: blob.type || "text/plain" }), { overwrite: true });
    setText(draft);
    actions.toast("Saved.");
  };
  const lines = draft.split("\n").length;
  return (
    <div className="text-view">
      <div className="viewer-bar">
        {(isMd || isHtml) && (
          <div className="seg" role="group" aria-label="View">
            <button type="button" className={mode === "preview" ? "on" : ""} onClick={() => setMode("preview")}>Preview</button>
            <button type="button" className={mode === "code" ? "on" : ""} onClick={() => setMode("code")}>{isMd ? "Source" : "Code"}</button>
          </div>
        )}
        <span className="muted small">{lines} lines · {fmtBytes(new Blob([draft]).size)}</span>
        <button type="button" className="btn small primary" disabled={!dirty} onClick={() => void save()}>{dirty ? "Save" : "Saved"}</button>
      </div>
      {mode === "preview" && isMd && <article className="markdown pad" dangerouslySetInnerHTML={{ __html: renderMarkdown(draft) }} />}
      {mode === "preview" && isHtml && html !== null && (
        <iframe className="html-preview" title="HTML preview" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={html} />
      )}
      {mode === "code" && (
        <div className="code-edit">
          <div className="gutter" ref={gutter} aria-hidden="true">
            {Array.from({ length: Math.min(lines, 20000) }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <textarea
            spellCheck={false}
            value={draft}
            aria-label={`Edit ${baseName(path)}`}
            onChange={(e) => setDraft(e.target.value)}
            onScroll={(e) => gutter.current && (gutter.current.scrollTop = e.currentTarget.scrollTop)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "s") {
                e.preventDefault();
                if (dirty) void save();
              }
              if (e.key === "Tab") {
                e.preventDefault();
                const el = e.currentTarget;
                const { selectionStart: a, selectionEnd: b } = el;
                setDraft(`${draft.slice(0, a)}  ${draft.slice(b)}`);
                requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

function DocFileView({ path, blob }: { path: string; blob: Blob }) {
  const [att, setAtt] = useState<Attachment | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sheet, setSheet] = useState(0);
  useEffect(() => {
    readAttachment(new File([blob], baseName(path)))
      .then(setAtt)
      .catch((e: Error) => setErr(e.message));
  }, [blob, path]);
  if (err) return <p className="muted small pad">{err}</p>;
  if (!att) return <p className="muted small pad">Opening…</p>;
  const useInTask = () => {
    useStore.setState({ attachment: att, docAction: "auto", docLangs: [], docSheet: sheet });
    filesUi.close();
    document.getElementById("task")?.focus();
    actions.toast(`${att.name} is attached. Tell Jason what to do with it.`);
  };
  return (
    <div className="pad">
      <div className="viewer-bar">
        {att.kind === "sheet" && att.sheets.length > 1 && (
          <select value={sheet} onChange={(e) => setSheet(Number(e.target.value))} aria-label="Sheet">
            {att.sheets.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
          </select>
        )}
        <span className="muted small">{att.kind === "sheet" ? `${Math.max(0, (att.sheets[sheet]?.rows.length ?? 1) - 1)} rows` : att.kind === "doc" ? `${att.pages.length} page${att.pages.length > 1 ? "s" : ""}` : att.kind === "image" ? `${att.width}×${att.height}` : `${att.slideCount} slides`}</span>
        <button type="button" className="btn small primary" onClick={useInTask}>📎 Use in a task</button>
      </div>
      {att.kind === "sheet" && (
        <div className="table-scroll">
          <table>
            <tbody>
              {(att.sheets[sheet]?.rows ?? []).slice(0, 60).map((row, i) => (
                <tr key={i}>{row.slice(0, 20).map((v, j) => (i === 0 ? <th key={j}>{String(v ?? "")}</th> : <td key={j}>{v instanceof Date ? v.toLocaleDateString() : String(v ?? "")}</td>))}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {att.kind === "doc" && att.pages.slice(0, 30).map((p) => (
        <div key={p.page} className="doc-page">
          <span className="muted small">Page {p.page}</span>
          <p>{p.text.slice(0, 4000)}</p>
        </div>
      ))}
      {att.kind === "slides" && <p className="muted small">PowerPoint file. Use it in a task to have Elena translate it.</p>}
    </div>
  );
}

function FileView({ path }: { path: string }) {
  const version = useFs((s) => s.version);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const url = useObjectUrl(blob && (IMG_RE.test(path) || /\.pdf$/i.test(path)) ? blob : null);
  useEffect(() => {
    let alive = true;
    read(path)
      .then((b) => alive && (setBlob(b), setErr(null)))
      .catch((e: Error) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
  }, [path, version]);
  if (err) return <p className="muted small pad">{err}</p>;
  if (!blob) return <p className="muted small pad">Opening…</p>;
  if (IMG_RE.test(path) && url) return <div className="img-view"><img src={url} alt={baseName(path)} /></div>;
  if (/\.pdf$/i.test(path) && url) return <iframe className="pdf-view" title={baseName(path)} src={url} />;
  if (/\.(xlsx|docx|pptx)$/i.test(path)) return <DocFileView path={path} blob={blob} />;
  if (TEXT_RE.test(path) && blob.size <= 2 * 1024 * 1024) return <TextView path={path} blob={blob} />;
  return (
    <div className="pad">
      <p>{baseName(path)} · {fmtBytes(blob.size)}</p>
      <p className="muted small">This file type can't be previewed here.</p>
      <button type="button" className="btn small primary" onClick={() => downloadBlob(blob, baseName(path))}>Download</button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// "Ask the team" about a folder or file

const MODE_INFO: Record<FolderMode, { label: string; who: string }> = {
  review: { label: "Review the code", who: "Omar (and Ravi for web files) lists bugs, security issues and improvements" },
  fix: { label: "Review and fix", who: "Omar fixes the main issues; fixed copies go into _agentfloor-fixes" },
  summarize: { label: "Summarize the documents", who: "Hana reads everything and writes one summary" },
  data: { label: "Describe the spreadsheets", who: "Sofia explains what's in them and what to analyse" },
};

function AskDialog() {
  const path = useFilesUi((s) => s.ask);
  const quota = useStore((s) => s.quota);
  const running = useStore((s) => s.running);
  const [info, setInfo] = useState<{ isFile: boolean; c: Collected } | null>(null);
  const [mode, setMode] = useState<FolderMode>("review");
  const [text, setText] = useState("");
  useEffect(() => {
    setInfo(null);
    setText("");
    if (!path) return;
    let alive = true;
    void (async () => {
      const isFile = !(await list(parentOf(path)).then((l) => l.find((e) => e.path === path)?.kind === "dir").catch(() => true));
      const c = await collect(path, isFile);
      if (!alive) return;
      setInfo({ isFile, c });
      setMode(suggestMode(c.files.map((f) => f.path)));
    })();
    return () => {
      alive = false;
    };
  }, [path]);
  if (!path) return null;
  const close = () => useFilesUi.setState({ ask: null });
  const tasksLeft = quota ? quota.limits.task - quota.used.task : 1;
  const start = () => {
    if (!info) return;
    close();
    filesUi.close();
    void services.docs?.folderCheck(path, info.isFile, mode, text.trim());
  };
  const single = info?.isFile && info.c.files.length === 1 && fileRole(info.c.files[0].path) !== "text";
  return (
    <div className="modal-backdrop" role="presentation" style={{ zIndex: 120 }} onClick={(e) => e.target === e.currentTarget && close()}>
      <section className="card modal ask-modal" role="dialog" aria-modal="true" aria-label="Ask the team">
        <header className="modal-head">
          <div>
            <h2>Ask the team</h2>
            <p className="muted small">{displayPath(path)}</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>×</button>
        </header>
        <div className="modal-body setup">
          {!info ? (
            <p className="muted small">Looking at the files…</p>
          ) : !info.c.files.length ? (
            <p className="notice small">Nothing the team can read here. They read text and code, PDF, Word and spreadsheets.</p>
          ) : (
            <>
              <p className="small">
                <b>{info.c.files.length}</b> file{info.c.files.length > 1 ? "s" : ""} will be read ({fmtBytes(info.c.chars)} of text)
                {info.c.skipped.length ? `, ${info.c.skipped.length} skipped (images, binaries, build folders or over the limit of ${FOLDER_LIMITS.files} files / ${fmtBytes(FOLDER_LIMITS.chars)})` : ""}.
              </p>
              <fieldset className="mode-pick">
                <legend className="sr-only">What should the team do?</legend>
                {(Object.keys(MODE_INFO) as FolderMode[]).map((m) => (
                  <label key={m} className={mode === m ? "on" : ""}>
                    <input type="radio" name="fmode" checked={mode === m} onChange={() => setMode(m)} />
                    <span>
                      <b>{MODE_INFO[m].label}</b>
                      <span className="muted small">{MODE_INFO[m].who}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label>
                <span>Anything specific? (optional)</span>
                <textarea rows={2} maxLength={1500} value={text} placeholder="e.g. “Check the contact form and mobile layout” or “Focus on the payment terms”" onChange={(e) => setText(e.target.value)} />
              </label>
              {single && <p className="muted small">Tip: for exact numbers or a translation of this one file, use “📎 Use in a task” when it's open.</p>}
              {isLocal(path) && <p className="muted small">The report is saved into this folder on your computer. Your original files are not changed.</p>}
              <div className="result-actions">
                <button type="button" className="btn primary" disabled={running || tasksLeft <= 0} onClick={start}>Start</button>
                <span className="muted small">Uses 1 team task{tasksLeft <= 0 ? ": none left today" : ""}.</span>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The window

export function FilesPanel() {
  const ui = useFilesUi();
  const version = useFs((s) => s.version);
  const [roots, setRoots] = useState<Mount[]>([]);
  const [space, setSpace] = useState<{ used: number; quota: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dirInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!ui.open) return;
    persistStorage();
    void mounts().then(setRoots);
    void usage().then(setSpace);
  }, [ui.open, version]);
  useEffect(() => {
    dirInput.current?.setAttribute("webkitdirectory", "");
  }, [ui.open]);

  if (!ui.open) return <AskDialog />;
  const target = ui.dir;
  const fromInput = async (files: FileList | null) => {
    if (!files?.length) return;
    await uploadInto(target, [...files].map((f) => ({ file: f, rel: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name })));
  };

  return (
    <>
      <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && filesUi.close()}>
        <section className="card modal files-modal" role="dialog" aria-modal="true" aria-label="Files">
          <header className="modal-head">
            <div>
              <h2>Files</h2>
              <p className="muted small">Everything the team makes is saved here. New files go into: <b>{displayPath(target)}</b></p>
            </div>
            <div className="files-tools">
              <button type="button" className="btn small" onClick={async () => filesUi.open(await mkdir(target, prompt("Folder name", "New folder") || "New folder"))}>＋ Folder</button>
              <button type="button" className="btn small" onClick={() => fileInput.current?.click()}>⬆ Upload files</button>
              <button type="button" className="btn small" onClick={() => dirInput.current?.click()}>⬆ Upload folder</button>
              {canOpenLocal() && (
                <button
                  type="button"
                  className="btn small primary"
                  onClick={async () => {
                    try {
                      const m = await mountLocal();
                      if (m) filesUi.open(`local:${m.id}:/`);
                    } catch (e) {
                      if ((e as Error).name !== "AbortError") actions.toast((e as Error).message);
                    }
                  }}
                >
                  💻 Open folder on my computer
                </button>
              )}
            </div>
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => filesUi.close()}>×</button>
            <input ref={fileInput} type="file" multiple hidden onChange={(e) => void fromInput(e.target.files).then(() => (e.target.value = ""))} />
            <input ref={dirInput} type="file" multiple hidden onChange={(e) => void fromInput(e.target.files).then(() => (e.target.value = ""))} />
          </header>
          <div className="files-body">
            <nav className="explorer" aria-label="Explorer">
              <ul>
                <TreeNode entry={{ path: "/", name: "Workspace", kind: "dir" }} depth={0} />
                {roots.map((m) => (
                  <TreeNode key={m.id} entry={{ path: `local:${m.id}:/`, name: m.name, kind: "dir" }} depth={0} mount={m} />
                ))}
              </ul>
              <p className="explorer-foot muted small">
                Saved in this browser{space ? ` · ${fmtBytes(space.used)} used` : ""}. {canOpenLocal() ? "Folders from your computer stay on your computer." : "Opening folders from your computer needs Chrome or Edge on desktop."}
              </p>
            </nav>
            <div className="editor">
              <div className="tabs-bar" role="tablist">
                {ui.tabs.map((t) => (
                  <div key={t} className={`ftab ${ui.active === t ? "on" : ""}`} role="tab" aria-selected={ui.active === t}>
                    <button type="button" onClick={() => useFilesUi.setState({ active: t })} title={displayPath(t)}>
                      {fileIcon(baseName(t))} {baseName(t)}
                    </button>
                    <button type="button" className="x" aria-label={`Close ${baseName(t)}`} onClick={() => filesUi.closeTab(t)}>×</button>
                  </div>
                ))}
              </div>
              <div className="editor-body">
                {ui.active ? (
                  <FileView key={ui.active} path={ui.active} />
                ) : (
                  <div className="editor-empty">
                    <p><b>Open a file from the explorer.</b></p>
                    <p className="muted small">Results land in Workspace › Results. Upload your own files or a whole project folder, then press 🤝 on any folder to have the team review code, summarize documents or describe spreadsheets.</p>
                    <p className="muted small">Tip: drag files from your computer onto a folder, or drag items between folders.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
      <AskDialog />
    </>
  );
}
