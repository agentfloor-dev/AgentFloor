// The visitor's business profile: saved in this browser, sent as reference with tasks and chats.
import { create } from "zustand";
import { PROFILE_FIELDS, profileBlock, type BusinessProfile } from "../../shared/profile";

const KEY = "agentfloor.profile";
const load = (): BusinessProfile => {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, unknown>;
    const p: BusinessProfile = {};
    for (const f of PROFILE_FIELDS) if (typeof o[f.key] === "string") p[f.key] = (o[f.key] as string).slice(0, f.max);
    return p;
  } catch {
    return {};
  }
};

export const useProfile = create<{ profile: BusinessProfile; open: boolean; on: boolean }>(() => {
  let on = true;
  try {
    on = localStorage.getItem(`${KEY}.on`) !== "0";
  } catch {
    // default on
  }
  return { profile: load(), open: false, on };
});

export const profileUi = {
  open: () => useProfile.setState({ open: true }),
  close: () => useProfile.setState({ open: false }),
  save(profile: BusinessProfile) {
    useProfile.setState({ profile });
    try {
      localStorage.setItem(KEY, JSON.stringify(profile));
    } catch {
      // storage full: lasts for this visit
    }
  },
  setOn(on: boolean) {
    useProfile.setState({ on });
    try {
      localStorage.setItem(`${KEY}.on`, on ? "1" : "0");
    } catch {
      // ignore
    }
  },
};

/** The block to send with a task or chat ("" when empty or switched off). */
export function currentProfileBlock(): string {
  const { profile, on } = useProfile.getState();
  return on ? profileBlock(profile) : "";
}

export const hasProfile = (p: BusinessProfile) => PROFILE_FIELDS.some((f) => p[f.key]?.trim());
