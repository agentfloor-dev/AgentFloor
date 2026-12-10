// Visitor counts, kept private: only how many times each step happened per day. No cookie, no visitor id, no IP
// address and no page content is stored; one row per day and step, a number that goes up. The owner reads them at
// /stats to see where people stop between the front page and a first task.
export const HIT_EVENTS = [
  "landing", // the front page opened (once per tab)
  "leader", // stepped into a leader's world (once per tab)
  "stage_task", // gave a task on the stage
  "stage_done", // that task came back done
  "share", // opened the share card for a leader
  "card_open", // someone opened a shared leader card's link
  "office_click", // pressed a way into the office from the front page
  "office", // the office opened (once per tab)
  "task", // gave a task in the office
] as const;
export type HitEvent = (typeof HIT_EVENTS)[number];
export const HIT_LABEL: Record<HitEvent, string> = {
  landing: "Opened the front page",
  leader: "Stepped into a leader's world",
  stage_task: "Gave a task on the stage",
  stage_done: "Got that task back",
  share: "Opened a share card",
  card_open: "Came in from a shared card",
  office_click: "Went on to the office",
  office: "Opened the office",
  task: "Gave a task in the office",
};
export interface HitsRes {
  days: { day: string; counts: Partial<Record<HitEvent, number>> }[];
}
