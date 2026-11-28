// Presence in the browser: one WebSocket to the office room. Shows other visitors' avatars on the
// floor, sends where yours is (only while it moves, a few times a second), and counts who's here.
import { create } from "zustand";
import type { AvatarSpec } from "../shared/avatar";
import type { ClientMsg, PPos, ServerMsg } from "../shared/presence";
import type { OfficeScene } from "./office/scene";

export const usePresence = create<{ n: number; connected: boolean }>(() => ({ n: 0, connected: false }));

const SEND_EVERY_MS = 200;

export function startPresence(scene: OfficeScene, getSpec: () => AvatarSpec | null, getPass: () => string | null): { setSpec: (s: AvatarSpec | null) => void; setPass: (p: string | null) => void; wave: () => void; stop: () => void } {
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
        for (const p of m.peers) scene.visitors.upsertOther(p.id, p.spec, toPos(p.pos), now, p.tier);
        usePresence.setState({ n: m.n, connected: true });
        break;
      case "join":
        scene.visitors.upsertOther(m.peer.id, m.peer.spec, toPos(m.peer.pos), now, m.peer.tier);
        break;
      case "spec":
        scene.visitors.upsertOther(m.id, m.spec, null, now, m.tier);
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
        break;
      case "count":
        usePresence.setState({ n: m.n });
        break;
    }
  };

  const connect = () => {
    if (stopped || ws) return;
    const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/presence`;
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
