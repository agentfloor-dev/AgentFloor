// The office events of a week, for the Office Weekly: the same clock-based schedule every visitor sees
// (see client/office/events.ts). Kept apart from the routes so it's easy to test.
import { isHolidaySeason } from "../shared/holiday";
import { eventOfHour, OFFICE_EVENTS, type OfficeEventId } from "../client/office/events";

/** How the Weekly counts each event. */
const EVENT_PLURAL: Record<OfficeEventId, string> = {
  pizza: "Pizza deliveries",
  powercut: "Power cuts",
  zoomies: "Rounds of Biscuit's zoomies",
  allhands: "Pop-up all-hands",
  coffee: "Coffee machine breakdowns",
  birthday: "Birthday parties",
  holiday: "Holiday cheers",
};

/** The office events of one week (the same clock-based schedule every visitor sees). */
export function weekEvents(fromMs: number, toMs: number): { counts: { id: OfficeEventId; title: string; count: number }[]; moment: { id: string; title: string; at: number } | null } {
  const counts = new Map<OfficeEventId, number>();
  const all: { id: OfficeEventId; at: number }[] = [];
  for (let h = Math.floor(fromMs / 3600_000); h * 3600_000 < toMs; h++) {
    const e = eventOfHour(h, isHolidaySeason(h * 3600_000));
    counts.set(e.id, (counts.get(e.id) ?? 0) + 1);
    all.push(e);
  }
  // the moment of the week: a birthday if there was one, else the first all-hands, else the first event
  const pick = all.find((e) => e.id === "birthday") ?? all.find((e) => e.id === "allhands") ?? all[0];
  return {
    counts: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, title: EVENT_PLURAL[id], count })),
    moment: pick ? { id: pick.id, title: OFFICE_EVENTS[pick.id].title, at: pick.at } : null,
  };
}
