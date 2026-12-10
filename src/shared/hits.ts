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
  "result_share", // made a link to a result from the stage
  "result_open", // came in from a shared result's "give them a task too"
  "today_open", // opened today's task
  "today_try", // took today's task to the stage to try their own
  "ask", // asked a leader a question
  "listen", // played an answer out loud
  "remix", // came in from a shared result's "make your own version"
  "welcome", // a returning visitor saw "welcome back"
  "embed_view", // a leader's Ask box was shown on another site
  "embed_ask", // someone asked in a leader's box on another site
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
  result_share: "Shared a result from the stage",
  result_open: "Came in from a shared result",
  today_open: "Opened today's task",
  today_try: "Tried today's task themselves",
  ask: "Asked a leader a question",
  listen: "Played an answer out loud",
  remix: "Came in to make their own version",
  welcome: "Came back (welcome back shown)",
  embed_view: "Ask box shown on another site",
  embed_ask: "Asked in a box on another site",
};
export interface HitsRes {
  days: { day: string; counts: Partial<Record<HitEvent, number>> }[];
}
