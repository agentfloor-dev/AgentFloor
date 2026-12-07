// The holidays in the office: the advent calendar (a door a day, each a little scene on the floor), the
// countdown to the year-end party, and Floor FM, the office radio with DJ Kwame.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { ADVENT, doorTime, DOOR_HOUR_UTC, isHolidaySeason, partyCountdown, partyNow, type AdventDoor } from "../../shared/holiday";
import { radio, useRadio } from "../holiday/radio";

interface HolidayUi {
  advent: boolean;
  /** Plays a door's scene in the office (set by the office view). */
  watch: ((d: AdventDoor) => void) | null;
}
export const useHolidayUi = create<HolidayUi>(() => ({ advent: false, watch: null }));
export const holidayUi = {
  openAdvent: () => useHolidayUi.setState({ advent: true }),
  close: () => useHolidayUi.setState({ advent: false }),
};

/** Is door `day` open for everyone now? (Today's opens at 12:00 UTC.) */
export function doorIsOpen(day: number, now = Date.now()): boolean {
  const d = new Date(now);
  if (d.getUTCMonth() === 0 && d.getUTCDate() <= 6) return true;
  if (d.getUTCMonth() !== 11) return false;
  const today = d.getUTCDate();
  if (today > 24) return true;
  if (day < today) return true;
  if (day > today) return false;
  const t = doorTime(now);
  return !!t && now >= t.at;
}

function useClock(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

const until = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`;
};

/** Header buttons: the advent calendar and the party countdown (in season), and the radio (always). */
export function HolidayHeader({ seasonal }: { seasonal: boolean }) {
  const now = useClock();
  const season = seasonal && isHolidaySeason(now);
  const on = season && partyNow(now) !== null;
  return (
    <>
      {season && (
        <button type="button" className="btn ghost small hide-sm hide-h2 holiday-btn" onClick={holidayUi.openAdvent} title="A door a day: each one is a little scene in the office">
          🎄 Advent
        </button>
      )}
      {on && (
        <span className="party-pill on hide-sm hide-h2" title="The year-end party, in the lounge. Everyone watching sees it at the same time.">
          🎉 The party is on!
        </span>
      )}
      <RadioButton holiday={season} />
    </>
  );
}

function RadioButton({ holiday }: { holiday: boolean }) {
  const on = useRadio((s) => s.on);
  const volume = useRadio((s) => s.volume);
  const line = useRadio((s) => s.line);
  useEffect(() => radio.setHoliday(holiday), [holiday]);
  return (
    <span className={`radio-box hide-sm hide-h2 ${on ? "on" : ""}`}>
      <button type="button" className="btn ghost small" aria-pressed={on} onClick={() => radio.toggle(holiday)} title={on ? "Turn Floor FM off" : "Floor FM: lo-fi for working, made live in your browser, with DJ Kwame"}>
        📻 Radio
      </button>
      {on && (
        <span className="radio-bar" role="region" aria-label="Floor FM">
          <b className="radio-live">On air</b>
          <span className="radio-ticker" aria-live="polite" title={line}>
            <b>Kwame:</b> {line}
          </span>
          <input type="range" min={0} max={1} step={0.05} value={volume} aria-label="Radio volume" onChange={(e) => radio.setVolume(Number(e.target.value))} />
          <button type="button" className="icon-btn" aria-label="Turn the radio off" onClick={() => radio.stop()}>
            ×
          </button>
        </span>
      )}
    </span>
  );
}

export function AdventCalendar() {
  const open = useHolidayUi((s) => s.advent);
  const watch = useHolidayUi((s) => s.watch);
  const now = useClock(15_000);
  if (!open) return null;
  const today = new Date(now).getUTCMonth() === 11 ? new Date(now).getUTCDate() : 0;
  const t = doorTime(now);
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && holidayUi.close()}>
      <section className="card modal advent-modal" role="dialog" aria-modal="true" aria-label="The advent calendar">
        <header className="modal-head">
          <div>
            <h2>The advent calendar</h2>
            <p className="muted small">
              A door a day until Christmas Eve. Each one opens at {DOOR_HOUR_UTC}:00 UTC for everyone at once, with a little scene on the floor. Missed one? Press it to watch it again.
            </p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={holidayUi.close}>
            ×
          </button>
        </header>
        <div className="modal-body">
          <ol className="advent-grid">
            {ADVENT.map((d) => {
              const isOpen = doorIsOpen(d.day, now);
              const isToday = d.day === today;
              return (
                <li key={d.day}>
                  <button
                    type="button"
                    className={`advent-door ${isOpen ? "open" : ""} ${isToday ? "today" : ""}`}
                    disabled={!isOpen}
                    onClick={() => {
                      holidayUi.close();
                      watch?.(d);
                    }}
                    title={isOpen ? `${d.title}: press to watch` : isToday && t ? `Opens today at ${DOOR_HOUR_UTC}:00 UTC (in ${until(t.at - now)})` : `Opens on December ${d.day}`}
                  >
                    <b>{d.day}</b>
                    <span>{isOpen ? d.title : isToday && t ? `Opens in ${until(t.at - now)}` : "Closed"}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {partyCountdown(now) !== null && (
            <p className="advent-party">
              🎉 The year-end party: December 19 at 18:00 UTC in the lounge{partyNow(now) !== null ? ". It's on right now!" : `, in ${until(partyCountdown(now)!)}.`} Everyone watching sees it at the same time.
            </p>
          )}
          <p className="muted small advent-links">
            Also this month: <a href="/santa" target="_blank" rel="noopener">Secret Santa</a> from the 15th, the year-end party on the 19th at 18:00 UTC, and the{" "}
            <a href="/weekly" target="_blank" rel="noopener">
              vote for a second office pet
            </a>
            .
          </p>
        </div>
      </section>
    </div>
  );
}
