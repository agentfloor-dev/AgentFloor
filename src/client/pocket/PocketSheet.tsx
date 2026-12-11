// The pocket office: on a phone the panel under the office becomes a chat app. Team: everyone as a chat
// list, grouped by floor (tap someone to talk or give them work, and the office shows where they sit). Task:
// the usual task box. Results: what the team made. The desktop layout doesn't change.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { bondOf } from "../../shared/bond";
import { floorOf, floorY, type FloorId } from "../../shared/grid";
import { TEAM, TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { callUi } from "../call/call";
import { sendChat } from "../chat";
import { Avatar } from "../components/bits";
import { runComposer } from "../docs/route";
import { hireDef } from "../hires/hires";
import { myWork } from "../mywork/mywork";
import { renderMarkdown } from "../markdown";
import { HOME_SEATS } from "../office/layout";
import type { OfficeScene } from "../office/scene";
import { useStore } from "../store";
import { useCost } from "../trust/cost";

export type PocketView = "team" | "task" | "results";
export const usePocket = create<{ view: PocketView; thread: EmployeeId | null }>(() => ({ view: "team", thread: null }));
export const pocket = {
  show: (view: PocketView) => usePocket.setState({ view, thread: null }),
  talkTo: (id: EmployeeId) => usePocket.setState({ view: "team", thread: id }),
};

/** A phone-sized screen (the layout where the panel is a sheet under the office). */
export function usePhone(): boolean {
  const q = "(max-width: 860px)";
  const [on, setOn] = useState(() => typeof matchMedia === "function" && matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => setOn(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return on;
}

const FLOOR_NAME: Record<FloorId, string> = {
  1: "Floor 1 · Core team and App Studio",
  2: "Floor 2 · Launch, Commerce, Creative, Onchain",
  3: "Floor 3 · Agent Studio, Support, Game Studio",
  4: "Floor 4 · Finance, People, Legal",
  5: "Floor 5 · Podcast Studio, Events",
};
const NO_MSGS: never[] = [];
const floorOfId = (id: EmployeeId): FloorId => (HOME_SEATS[id] ? floorOf(HOME_SEATS[id].y) : 1);
const clip = (s: string, n = 70) => {
  const t = s.replace(/[#*_`>|]+/g, "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export function PocketSheet({ scene, task, results }: { scene: OfficeScene | null; task: ReactNode; results: ReactNode }) {
  const { view, thread } = usePocket();
  const count = useStore((s) => s.results.length);
  const running = useStore((s) => s.running);
  const tourStep = useStore((s) => s.tourStep);
  // the tour points at the task box; a finished result shows itself
  useEffect(() => {
    if (tourStep != null && usePocket.getState().view !== "task") pocket.show("task");
  }, [tourStep]);
  // "Chat with …" from someone's card in the office opens their thread here
  const chatWith = useStore((s) => s.chatWith);
  useEffect(() => {
    if (!chatWith) return;
    useStore.setState({ chatWith: null });
    pocket.talkTo(chatWith);
  }, [chatWith]);
  const lastResult = useStore((s) => s.results[0]?.id);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (lastResult) pocket.show("results");
  }, [lastResult]);

  return (
    <div className="pocket">
      <nav className="pk-nav" role="tablist" aria-label="Panel">
        <button type="button" role="tab" aria-selected={view === "team"} className={view === "team" ? "on" : ""} onClick={() => pocket.show("team")}>Team</button>
        <button type="button" role="tab" aria-selected={view === "task"} className={view === "task" ? "on" : ""} onClick={() => pocket.show("task")}>{running ? "Task · working" : "Task"}</button>
        <button type="button" role="tab" aria-selected={view === "results"} className={view === "results" ? "on" : ""} onClick={() => pocket.show("results")}>
          Results{count ? <span className="pk-count">{count}</span> : null}
        </button>
      </nav>
      {view === "team" && (thread ? <Thread id={thread} scene={scene} /> : <TeamList scene={scene} />)}
      {view === "task" && task}
      {view === "results" && (
        <>
          <button type="button" className="pk-mywork" onClick={myWork.open}>🗂 My work: everything you made, kept on this phone</button>
          {results}
        </>
      )}
    </div>
  );
}

function TeamList({ scene }: { scene: OfficeScene | null }) {
  const chats = useStore((s) => s.chats);
  const statuses = useStore((s) => s.statuses);
  const totals = useCost((s) => s.totals);
  const [q, setQ] = useState("");
  const people = useMemo(() => TEAM.filter((e) => !e.custom || hireDef(e.id)), []);
  const needle = q.trim().toLowerCase();
  const shown = people.filter((e) => !needle || e.name.toLowerCase().includes(needle) || e.role.toLowerCase().includes(needle));
  // people you've talked to come first
  const talked = shown.filter((e) => chats[e.id]?.length).sort((a, b) => (chats[b.id]?.length ?? 0) - (chats[a.id]?.length ?? 0));
  const floors = ([1, 2, 3, 4, 5] as FloorId[]).map((f) => ({ f, list: shown.filter((e) => floorOfId(e.id) === f && !chats[e.id]?.length) })).filter((g) => g.list.length);
  const open = (id: EmployeeId) => {
    pocket.talkTo(id);
    // the office (the part above the panel) shows where they sit
    const seat = HOME_SEATS[id];
    if (scene && seat) {
      const f = floorOfId(id);
      scene.camLook(seat.x, seat.y - floorY(f), f, 2.2, 0.27);
      scene.select(id);
    }
  };
  const row = (id: EmployeeId) => {
    const e = TEAM_BY_ID[id];
    const msgs = chats[id] ?? [];
    const last = msgs[msgs.length - 1];
    const st = statuses[id]?.text;
    const bond = bondOf(totals[id]?.tasks ?? 0);
    return (
      <li key={id}>
        <button type="button" onClick={() => open(id)}>
          <Avatar id={id} size={42} />
          <span className="pk-who">
            <span className="pk-line1">
              <b>{e.name}</b>
              {bond.level > 0 && <em className="pk-bond">{bond.name}</em>}
            </span>
            <span className="pk-line2">{last ? `${last.role === "user" ? "You: " : ""}${clip(last.content)}` : st ? st : e.role}</span>
          </span>
        </button>
      </li>
    );
  };
  return (
    <div className="pk-team">
      <button type="button" className="pk-newtask" onClick={() => { pocket.show("task"); window.setTimeout(() => document.getElementById("task")?.focus(), 50); }}>
        <span aria-hidden="true">✏️</span>
        <span><b>Give the team a task</b><small>Jason splits it up and the right people do it</small></span>
      </button>
      <input className="pk-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Find someone (${people.length} people)`} aria-label="Find someone on the team" />
      {talked.length > 0 && (
        <>
          <h3 className="pk-floor">Your chats</h3>
          <ul className="pk-list">{talked.map((e) => row(e.id))}</ul>
        </>
      )}
      {floors.map((g) => (
        <section key={g.f}>
          <h3 className="pk-floor">{FLOOR_NAME[g.f]}</h3>
          <ul className="pk-list">{g.list.map((e) => row(e.id))}</ul>
        </section>
      ))}
      {!shown.length && <p className="muted small">Nobody by that name.</p>}
    </div>
  );
}

function Thread({ id, scene }: { id: EmployeeId; scene: OfficeScene | null }) {
  const e = TEAM_BY_ID[id];
  const msgs = useStore((s) => s.chats[id]) ?? NO_MSGS;
  const pending = useStore((s) => s.chatPending === id);
  const running = useStore((s) => s.running);
  const totals = useCost((s) => s.totals);
  const bond = bondOf(totals[id]?.tasks ?? 0);
  const [text, setText] = useState("");
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    // a long reply is read from its start; anything else, the newest at the bottom
    const last = el.lastElementChild as HTMLElement | null;
    const long = !pending && last && msgs[msgs.length - 1]?.role === "assistant" && last.offsetHeight > el.clientHeight;
    el.scrollTo({ top: long ? last.offsetTop - el.offsetTop - 6 : el.scrollHeight });
  }, [msgs.length, pending]); // eslint-disable-line react-hooks/exhaustive-deps
  const canChat = e.chattable && !e.holderOnly;
  const send = () => {
    if (!scene || !text.trim()) return;
    void sendChat(scene, id, text);
    setText("");
  };
  const asTask = () => {
    const t = text.trim();
    if (t.length < 3 || running) return;
    useStore.setState({ outputKind: "auto" });
    if (runComposer(t)) {
      setText("");
      pocket.show("task");
    }
  };
  return (
    <div className="pk-thread">
      <header className="pk-thead">
        <button type="button" className="pk-back" aria-label="Back to the team" onClick={() => pocket.show("team")}>‹</button>
        <Avatar id={id} size={38} />
        <div>
          <b>{e.name}</b>
          <span className="muted small">{e.role}{bond.level > 0 ? ` · ${bond.name}` : ""}</span>
        </div>
        {canChat && <button type="button" className="pk-call" aria-label={`Call ${e.name}`} title={`Call ${e.name}`} onClick={() => void callUi.open(id)}>📞</button>}
      </header>
      <ol className="pk-msgs" ref={list} aria-live="polite">
        {!msgs.length && <li className="pk-hint muted small">{canChat ? `Say hi to ${e.name}, ask a question, or write what you need and send it as a task.` : e.holderOnly ? `${e.name} works with verified $AGFL holders.` : `${e.name} works on the team's tasks. Give Jason a task and they'll be brought in.`}</li>}
        {msgs.map((m, i) =>
          m.role === "user" ? (
            <li key={i} className="me">{m.content}</li>
          ) : (
            // the team's replies are Markdown (lists, bold, colour codes), as in the desktop chat
            <li key={i} className={`pk-md ${m.note ? "note" : ""}`} dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />
          ),
        )}
        {pending && <li className="pk-typing" aria-label={`${e.name} is typing`}><i /><i /><i /></li>}
      </ol>
      {canChat ? (
        <form
          className="pk-compose"
          onSubmit={(ev) => {
            ev.preventDefault();
            send();
          }}
        >
          <textarea rows={1} value={text} maxLength={2000} onChange={(ev) => setText(ev.target.value)} placeholder={`Message ${e.name}`} aria-label={`Message ${e.name}`} />
          <button type="submit" className="btn small primary" disabled={!text.trim() || pending}>Send</button>
          <button type="button" className="link-btn small pk-astask" disabled={text.trim().length < 3 || running} onClick={asTask} title="The team does it as a task, and the result shows under Results">
            Send as a task
          </button>
        </form>
      ) : (
        <button type="button" className="btn block" onClick={() => pocket.show("task")}>Give the team a task</button>
      )}
    </div>
  );
}
