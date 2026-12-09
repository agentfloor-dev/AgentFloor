// Presence in the browser: one WebSocket to the office room. Shows other visitors' avatars on the
// floor, sends where yours is (only while it moves, a few times a second), and counts who's here.
import { create } from "zustand";
import type { AvatarSpec } from "../shared/avatar";
import { ROOM_ID, type ClientMsg, type PPos, type QueueItem, type ServerMsg, type SharedResult, type TeamStatus } from "../shared/presence";
import { isEmployeeId } from "../shared/team";
import type { OfficeScene, Tone } from "./office/scene";
import { actions } from "./store";

export const usePresence = create<{ n: number; connected: boolean }>(() => ({ n: 0, connected: false }));

// ---- private rooms (invite links: ?room=abc123xyz0) --------------------------------------------
const roomFromUrl = () => {
  try {
    const r = new URL(location.href).searchParams.get("room") ?? "";
    return ROOM_ID.test(r) ? r : null;
  } catch {
    return null;
  }
};
export const useRoom = create<{ id: string | null; share: boolean }>(() => ({ id: roomFromUrl(), share: true }));
/** what everyone else's team is working on, in a private room (by peer) */
export const useRoomQueue = create<{ peers: Record<string, { from: string; items: QueueItem[] }> }>(() => ({ peers: {} }));
const setRoomUrl = (id: string | null) => {
  const u = new URL(location.href);
  if (id) u.searchParams.set("room", id);
  else u.searchParams.delete("room");
  history.replaceState(null, "", u.toString());
};
export const roomLink = (id: string) => `${location.origin}/office?room=${id}`;
export const roomUi = {
  /** open a new private room (or keep the current one) and return its link */
  create() {
    let id = useRoom.getState().id;
    if (!id) {
      const a = crypto.getRandomValues(new Uint8Array(10));
      id = [...a].map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
      setRoomUrl(id);
      useRoom.setState({ id });
    }
    return roomLink(id);
  },
  leave() {
    setRoomUrl(null);
    useRoom.setState({ id: null });
  },
  setShare: (share: boolean) => useRoom.setState({ share }),
};

const SEND_EVERY_MS = 200;

export interface PresenceLink {
  setSpec: (s: AvatarSpec | null) => void;
  setPass: (p: string | null) => void;
  wave: () => void;
  /** private room only: share a result, or what the team is doing */
  shareResult: (r: SharedResult) => void;
  sendStatus: (s: TeamStatus) => void;
  sendQueue: (items: QueueItem[]) => void;
  /** true while applying a status that came from someone else (so it isn't sent back) */
  applying: () => boolean;
  stop: () => void;
}

export function startPresence(scene: OfficeScene, getSpec: () => AvatarSpec | null, getPass: () => string | null, room: string | null = null): PresenceLink {
  let applyingRemote = false;
  let ws: WebSocket | null = null;
  let stopped = false;
  let retry = 0;
  let retryTimer = 0;
  let hiddenTimer = 0;
  let last: PPos | null = null;
  let lastSent = 0;

  const send = (m: ClientMsg) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  };
  const myPos = (): PPos | null => {
    const p = scene.visitors.myPos();
    return p ? { x: p.x, y: p.y, f: p.facing, m: p.moving } : null;
  };

  const onMsg = (m: ServerMsg) => {
    const now = performance.now() / 1000;
    const toPos = (p: PPos | null) => (p ? { x: p.x, y: p.y, facing: p.f, moving: p.m } : null);
    switch (m.t) {
      case "init":
        scene.visitors.clearOthers();
        for (const p of m.peers) scene.visitors.upsertOther(p.id, p.spec, toPos(p.pos), now, p.tier, p.streak);
        usePresence.setState({ n: m.n, connected: true });
        break;
      case "join":
        scene.visitors.upsertOther(m.peer.id, m.peer.spec, toPos(m.peer.pos), now, m.peer.tier, m.peer.streak);
        break;
      case "spec":
        scene.visitors.upsertOther(m.id, m.spec, null, now, m.tier, m.streak);
        break;
      case "pos": {
        const o = scene.visitors.all().find((w) => !w.me && w.id === m.id);
        if (o) scene.visitors.upsertOther(m.id, o.spec, toPos(m.pos), now);
        break;
      }
      case "wave":
        scene.visitors.wave(m.id, now);
        break;
      case "leave":
        scene.visitors.removeOther(m.id);
        useRoomQueue.setState((s) => {
          const peers = { ...s.peers };
          delete peers[m.id];
          return { peers };
        });
        break;
      case "queue":
        if (!room) break;
        useRoomQueue.setState((s) => ({ peers: { ...s.peers, [m.id]: { from: m.from, items: m.items } } }));
        break;
      case "count":
        usePresence.setState({ n: m.n });
        break;
      case "result":
        if (!room) break;
        actions.addResult({ title: m.result.title, markdown: m.result.markdown, task: `Shared by ${m.from}`, mode: "normal", sharedBy: m.from });
        actions.toast(`${m.from} shared a result: ${m.result.title}`);
        break;
      case "status": {
        if (!room || !isEmployeeId(m.status.who)) break;
        applyingRemote = true;
        try {
          const tone = (["idle", "walk", "work", "wait"].includes(m.status.tone) ? m.status.tone : "work") as Tone;
          if (m.status.text) scene.setStatus(m.status.who, m.status.text, tone, 8000);
          else scene.clearStatus(m.status.who);
          scene.setWorking(m.status.who, tone === "work" && !!m.status.text);
        } finally {
          applyingRemote = false;
        }
        break;
      }
    }
  };

  const connect = () => {
    if (stopped || ws) return;
    const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/presence${room ? `?room=${room}` : ""}`;
    const sock = new WebSocket(url);
    ws = sock;
    sock.onopen = () => {
      retry = 0;
      last = myPos();
      send({ t: "hello", spec: getSpec(), pos: last, pass: getPass() });
    };
    sock.onmessage = (e) => {
      try {
        onMsg(JSON.parse(String(e.data)) as ServerMsg);
      } catch {
        // ignore anything odd
      }
    };
    sock.onclose = (e) => {
      ws = null;
      scene.visitors.clearOthers();
      usePresence.setState({ connected: false, n: 0 });
      if (stopped || document.hidden) return;
      // a full room waits longer before trying again
      const wait = e.code === 4001 ? 60_000 : Math.min(30_000, 1000 * 2 ** retry++);
      retryTimer = window.setTimeout(connect, wait);
    };
  };

  // where you are: sent while you move (throttled), and once when you stop
  const tick = window.setInterval(() => {
    const p = myPos();
    if (!p || !ws || ws.readyState !== WebSocket.OPEN) return;
    const changed = !last || Math.abs(p.x - last.x) > 0.04 || Math.abs(p.y - last.y) > 0.04 || p.f !== last.f || p.m !== last.m;
    const nowMs = Date.now();
    if (changed && nowMs - lastSent >= SEND_EVERY_MS) {
      send({ t: "pos", pos: p });
      last = p;
      lastSent = nowMs;
    }
  }, 100);

  // a tab in the background for a while lets go of its seat in the room
  const onVis = () => {
    clearTimeout(hiddenTimer);
    if (document.hidden) {
      hiddenTimer = window.setTimeout(() => ws?.close(1000, "hidden"), 60_000);
    } else if (!ws) {
      clearTimeout(retryTimer);
      connect();
    }
  };
  document.addEventListener("visibilitychange", onVis);
  connect();

  return {
    setSpec: (spec) => send({ t: "spec", spec }),
    setPass: (pass) => send({ t: "pass", pass }),
    shareResult: (result) => room && send({ t: "result", result: { title: result.title.slice(0, 160), markdown: result.markdown.slice(0, 60_000) } }),
    sendStatus: (status) => room && send({ t: "status", status }),
    sendQueue: (items) => room && send({ t: "queue", items }),
    applying: () => applyingRemote,
    wave: () => send({ t: "wave" }),
    stop: () => {
      stopped = true;
      clearInterval(tick);
      clearTimeout(retryTimer);
      clearTimeout(hiddenTimer);
      document.removeEventListener("visibilitychange", onVis);
      ws?.close(1000, "bye");
      ws = null;
      scene.visitors.clearOthers();
    },
  };
}
