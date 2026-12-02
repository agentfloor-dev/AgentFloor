// Presence: who else is looking at the office right now. Messages over one WebSocket, JSON.
import type { AvatarSpec } from "./avatar";

export type PFacing = "+x" | "-x" | "+y" | "-y";
export interface PPos {
  x: number;
  y: number;
  f: PFacing;
  m: boolean;
}

/** browser → server */
/** a result shared with everyone in a private room */
export interface SharedResult {
  title: string;
  markdown: string;
}
/** what the team is doing in someone's office (mirrored to the others in a private room) */
export interface TeamStatus {
  who: string;
  text: string;
  tone: string;
}

/** one job in someone's office, for the shared queue of a private room */
export interface QueueItem {
  id: string;
  title: string;
  state: "doing" | "done";
  /** who on the team is on it (an employee id) */
  who?: string;
  at: number;
}

export type ClientMsg =
  | { t: "hello"; spec: AvatarSpec | null; pos: PPos | null; pass?: string | null }
  | { t: "spec"; spec: AvatarSpec | null }
  | { t: "pass"; pass: string | null }
  | { t: "pos"; pos: PPos }
  | { t: "wave" }
  | { t: "result"; result: SharedResult }
  | { t: "status"; status: TeamStatus }
  | { t: "queue"; items: QueueItem[] };

export interface Peer {
  id: string;
  spec: AvatarSpec;
  pos: PPos | null;
  /** verified $AGFL holder tier (0 none, 1 Holder, 2 Supporter) */
  tier: number;
  /** hold-streak level 0–3 */
  streak?: number;
}

/** server → browser */
export type ServerMsg =
  | { t: "init"; you: string; peers: Peer[]; n: number }
  | { t: "join"; peer: Peer }
  | { t: "spec"; id: string; spec: AvatarSpec; tier: number; streak?: number }
  | { t: "pos"; id: string; pos: PPos }
  | { t: "wave"; id: string }
  | { t: "leave"; id: string }
  | { t: "count"; n: number }
  | { t: "result"; id: string; from: string; result: SharedResult }
  | { t: "status"; status: TeamStatus }
  | { t: "queue"; id: string; from: string; items: QueueItem[] };

export const PRESENCE = {
  /** people in the room at once (with or without an avatar) */
  maxRoom: 60,
  /** connections from one IP */
  maxPerIp: 4,
  /** position updates a browser may send per second */
  maxMsgsPerSecond: 8,
  maxMsgBytes: 1024,
  /** private rooms (invite links): people, and the size of a shared result */
  maxPrivateRoom: 12,
  maxResultBytes: 60_000,
  /** a shared result per tab at most this often */
  resultEverySeconds: 8,
};

/** Invite-link room ids: 10 lowercase letters and digits. */
export const ROOM_ID = /^[a-z0-9]{10}$/;
