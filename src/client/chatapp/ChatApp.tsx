// agentfloor.works/chat: the team as a chat app. Pick who to talk to on the left (one person, or the
// whole team through Jason), talk in the middle. Same people, same rules and allowance as the office.
import { useEffect, useMemo, useRef, useState } from "react";
import { HOLDER_ONLY_IDS, TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { api } from "../api";
import { startAccount, useAccount, accountUi } from "../account/account";
import { AccountPanel } from "../components/AccountPanel";
import { VoiceButton } from "../components/VoiceButton";
import { documentText, readAttachment, AttachError } from "../docs/attach";
import { saveResult } from "../files/save";
import { applyHires, useHires } from "../hires/hires";
import { renderMarkdown } from "../markdown";
import { actions, useStore } from "../store";
import { convs, useConversations, type ChatWho, type Conversation, type ConvMsg } from "./conversations";
import { matches, peopleGroups, suggestionsFor } from "./people";
import { portrait } from "./portrait";
import { asTeamTask, sendMessage } from "./send";
import "./chat.css";

const TEAM_FACES: EmployeeId[] = ["jason", "hana", "lukas", "leo"];

function Face({ id, size, online = false }: { id: EmployeeId; size: number; online?: boolean }) {
  const src = useMemo(() => portrait(id, size), [id, size, TEAM_BY_ID[id]?.shirt, TEAM_BY_ID[id]?.name]);
  return (
    <span className={`cx-face${online ? " online" : ""}`} style={{ width: size, height: size }}>
      {src && <img src={src} alt="" width={size} height={size} />}
    </span>
  );
}

function Stack({ size }: { size: number }) {
  return (
    <span className="cx-stack">
      {TEAM_FACES.map((id) => (
        <Face key={id} id={id} size={size} />
      ))}
    </span>
  );
}

const nameOf = (w: ChatWho) => (w === "team" ? "The whole team" : TEAM_BY_ID[w]?.name ?? "Someone");
const voiceOk = (id: EmployeeId) => /^[a-z]+$/.test(id);

/** Read a file into text the person can work with. */
async function fileText(file: File): Promise<{ name: string; text: string }> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (["txt", "md", "markdown", "json", "html"].includes(ext)) {
    if (file.size > 2_000_000) throw new AttachError("That file is larger than 2 MB.");
    return { name: file.name, text: await file.text() };
  }
  const a = await readAttachment(file);
  if (a.kind === "doc") return { name: a.name, text: documentText(a) };
  if (a.kind === "sheet") {
    const csv = a.sheets
      .map((s) => `--- Sheet: ${s.name} ---\n${s.rows.slice(0, 400).map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? ""))).join(",")).join("\n")}`)
      .join("\n\n");
    return { name: a.name, text: csv };
  }
  throw new AttachError("Attach a PDF, Word, Excel, CSV or text file.");
}

/** A reply, typed out on screen the first time it's shown. */
function Reply({ m, animate, onDone }: { m: ConvMsg; animate: boolean; onDone: () => void }) {
  const [n, setN] = useState(animate ? 0 : m.content.length);
  useEffect(() => {
    if (!animate) return;
    const total = m.content.length;
    const step = Math.max(3, Math.ceil(total / 90)); // about 1.5 s whatever the length
    const t = window.setInterval(() => setN((v) => Math.min(total, v + step)), 16);
    return () => window.clearInterval(t);
  }, [animate, m.content]);
  useEffect(() => {
    if (animate && n >= m.content.length) onDone();
  }, [animate, n, m.content.length]);
  const html = useMemo(() => renderMarkdown(m.content.slice(0, n)), [m.content, n]);
  return <div className="cx-md" dangerouslySetInnerHTML={{ __html: html }} />;
}

function Message({ m, who, conv, animate }: { m: ConvMsg; who: EmployeeId; conv: Conversation; animate: boolean }) {
  const [speaking, setSpeaking] = useState(false);
  if (m.role === "user")
    return (
      <div className="cx-msg me">
        <div className="cx-bub">
          {m.file && <span className="cx-file">📄 {m.file}</span>}
          {m.content}
        </div>
      </div>
    );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(m.content);
      actions.toast("Copied.");
    } catch {
      actions.toast("Select the text and copy it.");
    }
  };
  const speak = async () => {
    if (speaking) return;
    setSpeaking(true);
    try {
      const blob = await api.speak({ visitorId: useStore.getState().visitorId, text: m.content.replace(/[#*_`>|]/g, " ").slice(0, 1800), voice: who });
      const a = new Audio(URL.createObjectURL(blob));
      a.onended = () => setSpeaking(false);
      await a.play();
    } catch {
      setSpeaking(false);
      actions.toast("The voice isn't available right now.");
    }
  };
  const save = async () => {
    const r = { id: crypto.randomUUID(), title: conv.title, markdown: m.content, task: conv.messages.filter((x) => x.role === "user").slice(-1)[0]?.content ?? conv.title, createdAt: Date.now(), mode: "normal" as const };
    useStore.setState((s) => ({ results: [r, ...s.results].slice(0, 20) }));
    try {
      await saveResult(r);
      actions.toast("Saved to Files › Results. It's in the office too.");
    } catch {
      actions.toast("Saved to your results.");
    }
  };
  const done = () => useConversations.setState({ typing: null });
  return (
    <div className={`cx-msg ai${m.note ? " note" : ""}`}>
      <Face id={who} size={34} />
      <div className="cx-body">
        <Reply m={m} animate={animate} onDone={done} />
        {!m.note && !animate && (
          <div className="cx-acts">
            <button type="button" onClick={() => void copy()}>Copy</button>
            {voiceOk(who) && <button type="button" onClick={() => void speak()} disabled={speaking}>{speaking ? "Speaking…" : "Read aloud"}</button>}
            <button type="button" onClick={() => void save()}>Save to Files</button>
          </div>
        )}
      </div>
    </div>
  );
}

export function ChatApp() {
  const { list, activeId, who, pending, typing } = useConversations();
  const quota = useStore((s) => s.quota);
  const toast = useStore((s) => s.toast);
  const account = useAccount((s) => s.account);
  const hires = useHires((s) => s.list);
  const [q, setQ] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [menu, setMenu] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = "Chat · AgentFloor";
    applyHires();
    startAccount();
    void api.quota(useStore.getState().visitorId).then(actions.setQuota).catch(() => undefined);
    // /chat?with=lukas opens a chat with someone
    const qs = new URLSearchParams(location.search);
    const w = qs.get("with");
    if (w && (w === "team" || TEAM_BY_ID[w as EmployeeId])) convs.open(w as ChatWho);
    // /chat?c=<id> opens a thread (e.g. one started with "Continue in chat" on a result)
    const c = convs.get(qs.get("c"));
    if (c) convs.open(c.who, c.id);
  }, []);

  const conv = convs.get(activeId);
  const current: ChatWho = conv?.who ?? who;
  const speaker: EmployeeId = current === "team" ? "jason" : current;
  const groups = useMemo(() => peopleGroups(hires.map((h) => h.id)).map((g) => ({ ...g, people: g.people.filter((e) => matches(e, q)) })).filter((g) => g.people.length), [hires, q]);
  const holderLocked = HOLDER_ONLY_IDS.includes(speaker);
  const chatsLeft = quota ? (quota.owner ? null : Math.max(0, quota.limits.chat - quota.used.chat)) : undefined;

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [conv?.messages.length, pending]);
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(220, ta.scrollHeight)}px`;
  }, [text]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("cx-search")?.focus();
      }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);

  const pick = (w: ChatWho) => {
    convs.open(w);
    setMenu(false);
    setFile(null);
    window.setTimeout(() => taRef.current?.focus(), 50);
  };
  const submit = () => {
    if (pending || (!text.trim() && !file)) return;
    void sendMessage(text, file ?? undefined);
    setText("");
    setFile(null);
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      setFile(await fileText(f));
    } catch (err) {
      actions.toast(err instanceof AttachError ? err.message : "That file couldn't be read.");
    }
  };

  const person = current === "team" ? null : TEAM_BY_ID[current];
  const sugg = suggestionsFor(speaker);

  return (
    <div className={`cx${menu ? " menu-open" : ""}`}>
      <aside className="cx-sb">
        <a className="cx-brand" href="/" aria-label="AgentFloor">
          <svg viewBox="0 0 100 100" width="30" height="30" aria-hidden="true"><polygon points="10,50 50,70 50,82 10,62" fill="#1E3FAE" /><polygon points="50,70 90,50 90,62 50,82" fill="#2549C8" /><polygon points="50,30 90,50 50,70 10,50" fill="#2F5BEA" /><g fill="#fff"><rect x="31" y="33" width="10" height="11" rx="5" /><circle cx="36" cy="27.5" r="4.6" /><rect x="59" y="33" width="10" height="11" rx="5" /><circle cx="64" cy="27.5" r="4.6" /></g><g fill="#FFB020"><rect x="45" y="43" width="10" height="11" rx="5" /><circle cx="50" cy="37.5" r="4.6" /></g></svg>
          <span>Agent<b>Floor</b></span>
          <em>Chat</em>
        </a>
        <button type="button" className="cx-new" onClick={() => pick(current)}>
          <span aria-hidden="true">+</span> New chat
        </button>
        <label className="cx-search">
          <span aria-hidden="true">⌕</span>
          <input id="cx-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${groups.reduce((n, g) => n + g.people.length, 0) || ""} people`} aria-label="Search people" />
          <kbd>⌘K</kbd>
        </label>
        <button type="button" className={`cx-teamcard${current === "team" ? " on" : ""}`} onClick={() => pick("team")}>
          <Stack size={30} />
          <span>
            <b>Ask the whole team</b>
            <small>Jason answers and can hand it to the team</small>
          </span>
        </button>
        <div className="cx-scroll">
          {list.length > 0 && !q && (
            <>
              <div className="cx-gh">Recent</div>
              {list.slice(0, 12).map((c) => (
                <div key={c.id} className={`cx-recent${c.id === activeId ? " on" : ""}`}>
                  <button type="button" onClick={() => { convs.open(c.who, c.id); setMenu(false); }}>
                    <Face id={c.who === "team" ? "jason" : c.who} size={22} />
                    <span>{c.title}</span>
                  </button>
                  <button type="button" className="cx-x" aria-label={`Delete "${c.title}"`} onClick={() => convs.remove(c.id)}>×</button>
                </div>
              ))}
            </>
          )}
          {groups.map((g) => (
            <div key={g.title}>
              <div className="cx-gh">
                {g.title}
                <em>{g.people.length}</em>
              </div>
              {g.people.map((e) => (
                <button type="button" key={e.id} className={`cx-row${current === e.id ? " on" : ""}`} onClick={() => pick(e.id)}>
                  <Face id={e.id} size={34} />
                  <span className="cx-nm">
                    <b>
                      {e.name}
                      {e.holderOnly && <i className="cx-lock" title="Verified $AGFL holders only">🔒</i>}
                    </b>
                    <small>{e.role}</small>
                  </span>
                </button>
              ))}
            </div>
          ))}
          {!groups.length && <p className="cx-none">Nobody matches "{q}".</p>}
        </div>
        <button type="button" className="cx-acct" onClick={() => accountUi.open()}>
          <span className="cx-dot">{account ? (account.email?.[0] ?? "A").toUpperCase() : "→"}</span>
          <span>
            <b>{account ? "Your account" : "Sign in"}</b>
            <small>{account ? "Chats follow you to any device" : "Keep your chats on every device"}</small>
          </span>
        </button>
      </aside>
      <button type="button" className="cx-scrim" aria-label="Close the list" onClick={() => setMenu(false)} />

      <main className="cx-main">
        <header className="cx-top">
          <button type="button" className="cx-burger" aria-label="People and chats" onClick={() => setMenu(true)}>
            <span />
            <span />
            <span />
          </button>
          {current === "team" ? <Stack size={36} /> : <Face id={speaker} size={40} online />}
          <div className="cx-who">
            <b>{nameOf(current)}</b>
            <small>{current === "team" ? "Jason reads it and brings in who fits" : `${person?.role ?? ""}`}</small>
          </div>
          <div className="cx-sp" />
          {conv && (
            <a className="cx-ghost" href={`/office?task=${encodeURIComponent(asTeamTask(conv))}`} title="Open the office with this as a task for the team">
              Give this to the team
            </a>
          )}
          <a className="cx-office" href="/office">
            Open the office
          </a>
        </header>

        <div className="cx-thread" ref={threadRef}>
          {!conv ? (
            <div className="cx-hero">
              <Face id={speaker} size={96} online />
              <h1>{current === "team" ? "What are we working on today?" : `Hi, I'm ${person?.name}.`}</h1>
              <p>{current === "team" ? "Ask anything. Jason answers, and when it needs more people he hands it to the team in the office: research, writing, numbers, design, code, launches and more." : person?.skills}</p>
              {holderLocked && <p className="cx-lockmsg">🔒 Theo works with verified $AGFL holders only. Verify in the office under Holders.</p>}
              <div className="cx-sug">
                {sugg.map(([a, b]) => (
                  <button type="button" key={a + b} onClick={() => { setText(`${a} ${b}`.replace(/\s+/g, " ")); taRef.current?.focus(); }}>
                    <b>{a}</b>
                    <small>{b}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="cx-list">
              {conv.messages.map((m) => (
                <Message key={m.at + m.role} m={m} who={speaker} conv={conv} animate={typing === `${conv.id}:${m.at}`} />
              ))}
              {pending === conv.id && (
                <div className="cx-msg ai">
                  <Face id={speaker} size={34} />
                  <div className="cx-typing">
                    <i />
                    <i />
                    <i />
                    <span>{current === "team" ? "Jason" : person?.name} is writing…</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="cx-composer">
          <div className="cx-box">
            {file && (
              <div className="cx-chip">
                📄 {file.name}
                <button type="button" aria-label="Remove the file" onClick={() => setFile(null)}>×</button>
              </div>
            )}
            <textarea
              ref={taRef}
              value={text}
              rows={1}
              maxLength={2000}
              placeholder={`Message ${current === "team" ? "the team" : person?.name ?? ""}…`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              aria-label="Your message"
            />
            <div className="cx-tools">
              <button type="button" className="cx-tb" aria-label="Attach a file" title="Attach a PDF, Word, Excel, CSV or text file" onClick={() => fileRef.current?.click()}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 11.5l-8 8a5 5 0 01-7-7l8.5-8.5a3.3 3.3 0 014.7 4.7L9.7 17.2a1.7 1.7 0 01-2.4-2.4L15 7" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /></svg>
              </button>
              <input ref={fileRef} type="file" hidden accept=".pdf,.docx,.xlsx,.csv,.txt,.md,.json" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
              <span className="cx-voice">
                <VoiceButton onText={(t) => setText((v) => (v ? `${v} ${t}` : t))} disabled={!!pending} />
              </span>
              <div className="cx-sp" />
              <span className="cx-quota">{chatsLeft === null ? "Unlimited" : chatsLeft === undefined ? "" : `${chatsLeft} messages left today`}</span>
              <button type="button" className="cx-send" aria-label="Send" disabled={!!pending || (!text.trim() && !file)} onClick={submit}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </div>
          </div>
          <div className="cx-fine">{current === "team" ? "Everyone here is an AI. Check facts, numbers and claims." : `${person?.name} is an AI. Check important facts and numbers before you rely on them.`}</div>
        </div>
      </main>
      {toast && <div className="cx-toast" role="status">{toast}</div>}
      <AccountPanel />
    </div>
  );
}
