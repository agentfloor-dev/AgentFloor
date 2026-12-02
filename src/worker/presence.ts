// The presence room: one Durable Object for the whole office. Each open tab holds a WebSocket;
// visitors who stepped in (an avatar) are shown to everyone else, and everyone is counted.
// Hibernatable WebSockets: an idle room costs nothing, and state lives on each socket.
// Nothing is stored: no IPs are kept (only a salted hash, for the per-IP cap), ids are random.
import { DurableObject } from "cloudflare:workers";
import { forTier, sanitizeAvatar, type AvatarSpec } from "../shared/avatar";
import { readPassInfo } from "./holder";
import { PRESENCE, type ClientMsg, type Peer, type PFacing, type PPos, type ServerMsg } from "../shared/presence";
import { FLOOR2_Y, GRID_H, GRID_W, inBuilding, inLounge } from "../shared/grid";
import type { Env } from "./env";

interface Tag {
  id: string;
  ip: string;
  spec: AvatarSpec | null;
  pos: PPos | null;
  tier: number;
  /** hold-streak level 0–3 (name tag colour, a lounge seat at 2+) */
  streak?: number;
  /** private room (invite link): results and team status are shared */
  priv: boolean;
  lastResult: number;
  /** last shared queue (private rooms), to keep it to a few updates a second */
  lastQueue?: number;
  /** rate limit window */
  win: number;
  count: number;
}

const FACINGS: PFacing[] = ["+x", "-x", "+y", "-y"];

/** A position, or null when it's off the floor (or inside the Holder Lounge without holder status). */
function cleanPos(p: unknown, tier = 0): PPos | null {
  if (!p || typeof p !== "object") return null;
  const o = p as Record<string, unknown>;
  const x = Number(o.x), y = Number(o.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !inBuilding(Math.min(x, GRID_W - 0.01), Math.min(y, y >= FLOOR2_Y ? FLOOR2_Y + GRID_H - 0.01 : GRID_H - 0.01))) return null;
  if (!tier && inLounge(Math.floor(x), Math.floor(y))) return null;
  const f = FACINGS.includes(o.f as PFacing) ? (o.f as PFacing) : "+y";
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, f, m: o.m === true };
}

const randomId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("");

export class Presence extends DurableObject<Env> {
  private tag(ws: WebSocket): Tag | null {
    return (ws.deserializeAttachment() as Tag | null) ?? null;
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // closing
    }
  }

  private broadcast(msg: ServerMsg, except?: WebSocket) {
    const s = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      try {
        ws.send(s);
      } catch {
        // closing
      }
    }
  }

  private peers(except?: WebSocket): Peer[] {
    const out: Peer[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const t = this.tag(ws);
      if (t?.spec) out.push({ id: t.id, spec: forTier(t.spec, t.tier), pos: t.pos, tier: t.tier, streak: t.streak ?? 0 });
    }
    return out;
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const ip = req.headers.get("X-Presence-Ip") ?? "local";
    const priv = req.headers.get("X-Presence-Private") === "1";
    const cap = priv ? PRESENCE.maxPrivateRoom : PRESENCE.maxRoom;
    const all = this.ctx.getWebSockets();
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    // a full room (or too many tabs from one place): say so, then close
    const fromIp = all.filter((w) => this.tag(w)?.ip === ip).length;
    if (all.length >= cap || fromIp >= PRESENCE.maxPerIp) {
      server.close(4001, all.length >= cap ? "room full" : "too many tabs");
      return new Response(null, { status: 101, webSocket: client });
    }
    const tag: Tag = { id: randomId(), ip, spec: null, pos: null, tier: 0, priv, lastResult: 0, win: 0, count: 0 };
    server.serializeAttachment(tag);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const t = this.tag(ws);
    if (!t || typeof raw !== "string" || raw.length > (t.priv ? PRESENCE.maxResultBytes + 2000 : PRESENCE.maxMsgBytes)) return;
    // rate limit: drop what goes over, close persistent floods
    const sec = Math.floor(Date.now() / 1000);
    if (sec !== t.win) {
      t.win = sec;
      t.count = 0;
    }
    if (++t.count > PRESENCE.maxMsgsPerSecond) {
      if (t.count > PRESENCE.maxMsgsPerSecond * 5) ws.close(4008, "too many messages");
      ws.serializeAttachment(t);
      return;
    }
    let m: ClientMsg;
    try {
      m = JSON.parse(raw) as ClientMsg;
    } catch {
      return;
    }
    switch (m.t) {
      case "hello": {
        ({ tier: t.tier, streak: t.streak } = await readPassInfo(this.env, m.pass));
        t.spec = sanitizeAvatar(m.spec);
        t.pos = cleanPos(m.pos, t.tier);
        ws.serializeAttachment(t);
        const n = this.ctx.getWebSockets().length;
        this.send(ws, { t: "init", you: t.id, peers: this.peers(ws), n });
        if (t.spec) this.broadcast({ t: "join", peer: { id: t.id, spec: forTier(t.spec, t.tier), pos: t.pos, tier: t.tier, streak: t.streak ?? 0 } }, ws);
        this.broadcast({ t: "count", n }, ws);
        break;
      }
      case "spec": {
        const spec = sanitizeAvatar(m.spec);
        const had = !!t.spec;
        t.spec = spec;
        ws.serializeAttachment(t);
        if (spec && had) this.broadcast({ t: "spec", id: t.id, spec: forTier(spec, t.tier), tier: t.tier, streak: t.streak ?? 0 }, ws);
        else if (spec) this.broadcast({ t: "join", peer: { id: t.id, spec: forTier(spec, t.tier), pos: t.pos, tier: t.tier, streak: t.streak ?? 0 } }, ws);
        else if (had) this.broadcast({ t: "leave", id: t.id }, ws);
        break;
      }
      case "pass": {
        ({ tier: t.tier, streak: t.streak } = await readPassInfo(this.env, m.pass));
        ws.serializeAttachment(t);
        if (t.spec) this.broadcast({ t: "spec", id: t.id, spec: forTier(t.spec, t.tier), tier: t.tier, streak: t.streak ?? 0 }, ws);
        break;
      }
      case "pos": {
        const pos = cleanPos(m.pos, t.tier);
        if (!pos) return;
        t.pos = pos;
        ws.serializeAttachment(t);
        if (t.spec) this.broadcast({ t: "pos", id: t.id, pos }, ws);
        break;
      }
      case "wave":
        ws.serializeAttachment(t);
        if (t.spec) this.broadcast({ t: "wave", id: t.id }, ws);
        break;
      case "result": {
        // private rooms only, not too often, plain text sizes
        const now = Date.now();
        if (!t.priv || now - t.lastResult < PRESENCE.resultEverySeconds * 1000) return ws.serializeAttachment(t);
        const r = m.result as { title?: unknown; markdown?: unknown } | undefined;
        const title = typeof r?.title === "string" ? r.title.slice(0, 160) : "";
        const markdown = typeof r?.markdown === "string" ? r.markdown.slice(0, PRESENCE.maxResultBytes) : "";
        if (!title || !markdown) return ws.serializeAttachment(t);
        t.lastResult = now;
        ws.serializeAttachment(t);
        this.broadcast({ t: "result", id: t.id, from: t.spec?.name || "A teammate", result: { title, markdown } }, ws);
        break;
      }
      case "queue": {
        // private rooms only: what each person's team is working on, shown to everyone
        const now = Date.now();
        if (!t.priv || now - (t.lastQueue ?? 0) < 700) return ws.serializeAttachment(t);
        t.lastQueue = now;
        ws.serializeAttachment(t);
        const raw = Array.isArray(m.items) ? (m.items as unknown[]).slice(0, 12) : [];
        const items = raw
          .map((x) => x as { id?: unknown; title?: unknown; state?: unknown; who?: unknown; at?: unknown })
          .filter((x) => typeof x.id === "string" && /^[A-Za-z0-9-]{4,40}$/.test(x.id) && typeof x.title === "string")
          .map((x) => ({
            id: x.id as string,
            title: (x.title as string).slice(0, 90),
            state: x.state === "done" ? ("done" as const) : ("doing" as const),
            ...(typeof x.who === "string" && /^[a-z]{2,12}$/.test(x.who) ? { who: x.who } : {}),
            at: typeof x.at === "number" && Number.isFinite(x.at) ? x.at : now,
          }));
        this.broadcast({ t: "queue", id: t.id, from: t.spec?.name || "A teammate", items }, ws);
        break;
      }
      case "status": {
        if (!t.priv) return ws.serializeAttachment(t);
        ws.serializeAttachment(t);
        const s = m.status as { who?: unknown; text?: unknown; tone?: unknown } | undefined;
        if (typeof s?.who !== "string" || !/^[a-z]{2,12}$/.test(s.who)) return;
        const text = typeof s.text === "string" ? s.text.slice(0, 80) : "";
        const tone = typeof s.tone === "string" && /^[a-z]{2,8}$/.test(s.tone) ? s.tone : "work";
        this.broadcast({ t: "status", status: { who: s.who, text, tone } }, ws);
        break;
      }
      default:
        ws.serializeAttachment(t);
    }
  }

  private gone(ws: WebSocket) {
    const t = this.tag(ws);
    const n = this.ctx.getWebSockets().filter((w) => w !== ws).length;
    if (t?.spec) this.broadcast({ t: "leave", id: t.id }, ws);
    this.broadcast({ t: "count", n }, ws);
  }

  async webSocketClose(ws: WebSocket, code: number) {
    this.gone(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye");
    } catch {
      // already closed
    }
  }

  async webSocketError(ws: WebSocket) {
    this.gone(ws);
  }
}
