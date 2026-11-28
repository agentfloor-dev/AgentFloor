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
export type ClientMsg = { t: "hello"; spec: AvatarSpec | null; pos: PPos | null; pass?: string | null } | { t: "spec"; spec: AvatarSpec | null } | { t: "pass"; pass: string | null } | { t: "pos"; pos: PPos } | { t: "wave" };

export interface Peer {
  id: string;
  spec: AvatarSpec;
  pos: PPos | null;
  /** verified $AGFL holder tier (0 none, 1 Holder, 2 Supporter) */
  tier: number;
}

/** server → browser */
export type ServerMsg =
  | { t: "init"; you: string; peers: Peer[]; n: number }
  | { t: "join"; peer: Peer }
  | { t: "spec"; id: string; spec: AvatarSpec; tier: number }
  | { t: "pos"; id: string; pos: PPos }
  | { t: "wave"; id: string }
  | { t: "leave"; id: string }
  | { t: "count"; n: number };

export const PRESENCE = {
  /** people in the room at once (with or without an avatar) */
  maxRoom: 60,
  /** connections from one IP */
  maxPerIp: 4,
  /** position updates a browser may send per second */
  maxMsgsPerSecond: 8,
  maxMsgBytes: 1024,
};
