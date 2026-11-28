// Your avatar: how you look in the office (and to other visitors). Saved in this browser only.
import { create } from "zustand";
import { randomAvatar, sanitizeAvatar, type AvatarSpec } from "../office/visitors";

const KEY = "agentfloor.avatar";

function load(): AvatarSpec | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitizeAvatar(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

interface AvatarState {
  /** null: you haven't stepped into the office yet (or removed yourself) */
  spec: AvatarSpec | null;
  open: boolean;
}

export const useAvatar = create<AvatarState>(() => ({ spec: load(), open: false }));

export const avatarUi = {
  open: () => useAvatar.setState({ open: true }),
  close: () => useAvatar.setState({ open: false }),
  save(spec: AvatarSpec | null) {
    try {
      if (spec) localStorage.setItem(KEY, JSON.stringify(spec));
      else localStorage.removeItem(KEY);
    } catch {
      // private mode: it lasts for this visit only
    }
    useAvatar.setState({ spec });
  },
  /** the editor starts from your avatar, or a random one */
  draft: (): AvatarSpec => useAvatar.getState().spec ?? randomAvatar(),
};
