// Rosa's first-day quests: five small things that show the office, each noticed by itself (no button to tick).
// Shared so the list and the order are the same everywhere; the browser says which ones are done.

export const QUESTS = [
  { id: "picture", title: "Ask Pablo for a picture", hint: "Pick Image (Pablo) and describe it." },
  { id: "website", title: "Get a website from Ravi", hint: "Pick Website (Ravi) and say what it's for." },
  { id: "floor4", title: "Visit floor 4", hint: "Take the lift: Finance, People and Legal are up there." },
  { id: "handoff", title: "Pass work between desks", hint: "Send something from one desk to the next, like a new hire's pay to Finance." },
  { id: "wrapped", title: "Play your 2026 Wrapped", hint: "In the toolbar, until January 6." },
] as const;
export type QuestId = (typeof QUESTS)[number]["id"];

export interface QuestFacts {
  images: number;
  sites: number;
  floorsSeen: number[];
  handoffs: number;
  wrappedSeen: boolean;
  /** Wrapped is only there in the holidays: after that its quest counts as done */
  wrappedOpen: boolean;
}

export function questsDone(f: QuestFacts): Record<QuestId, boolean> {
  return {
    picture: f.images > 0,
    website: f.sites > 0,
    floor4: f.floorsSeen.includes(4),
    handoff: f.handoffs > 0,
    wrapped: f.wrappedSeen || !f.wrappedOpen,
  };
}

export const doneCount = (d: Record<QuestId, boolean>) => QUESTS.filter((q) => d[q.id]).length;
