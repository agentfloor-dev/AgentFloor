// What sits around the lobby: the countdown to the year-end party (and the party itself), and "welcome back" for
// someone who has been here before. The last visit is kept in this browser only.
import { useEffect, useState } from "react";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { api } from "../api";
import { portrait } from "../chatapp/portrait";
import { hit } from "../hits";
import { startMyWork, useMyWork } from "../mywork/mywork";
import { LEADERS } from "./leaders";
import { fmtLeft, partyIcs, partyIn, partyOn } from "./holiday";
import { useToday } from "./Today";

// ---- the last visit -------------------------------------------------------------------------------------

const KEY = "agentfloor.meet.visit";
export interface Visit {
  leader: string | null;
  at: number;
}
function read(): Visit | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Visit | null;
    return v && typeof v.at === "number" ? v : null;
  } catch {
    return null;
  }
}
function write(v: Visit) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* private mode: no memory, no harm */
  }
}
/** The visit before this one, read once when the page opens (then this visit is written). */
export const lastVisit: Visit | null = (() => {
  const prev = read();
  write({ leader: prev?.leader ?? null, at: Date.now() });
  return prev;
})();
/** Remember the leader whose world was opened. */
export function rememberLeader(id: string) {
  write({ leader: id, at: Date.now() });
}
/** Back after at least half an hour, with a leader picked last time. */
export const returning = !!lastVisit?.leader && Date.now() - lastVisit.at > 30 * 60_000 && LEADERS.some((l) => l.id === lastVisit.leader);

function since(at: number): string {
  const d = new Date(at), now = new Date();
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400_000);
  if (days <= 0) return "earlier today";
  if (days === 1) return "yesterday";
  if (days < 7) return d.toLocaleDateString("en-US", { weekday: "long" });
  return "your last visit";
}

export function Welcome({ onBack, onClose }: { onBack: (id: string) => void; onClose: () => void }) {
  const id = lastVisit!.leader as EmployeeId;
  const name = TEAM_BY_ID[id].name;
  const today = useToday((s) => s.today);
  const kept = useMyWork((s) => s.items.length);
  const [fresh, setFresh] = useState<number | null>(null);
  useEffect(() => {
    hit("welcome", true);
    void startMyWork();
    api
      .asks(id)
      .then((r) => setFresh(r.asks.filter((x) => x.at * 1000 > lastVisit!.at).length))
      .catch(() => setFresh(0));
  }, [id]);
  const lines: string[] = [];
  if (fresh) lines.push(`${name} answered ${fresh} new question${fresh === 1 ? "" : "s"} since ${since(lastVisit!.at)}.`);
  if (today && today.leader !== id) lines.push(`Today's task is ${TEAM_BY_ID[today.leader].name}'s.`);
  if (kept) lines.push(`${kept} thing${kept === 1 ? "" : "s"} you made ${kept === 1 ? "is" : "are"} in My work.`);
  if (!lines.length) lines.push(`${name} is right here for your next task.`);
  return (
    <aside className="mt-welcome" aria-label="Welcome back">
      <button type="button" className="mt-welcome-x" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <img src={portrait(id, 64)} alt="" width={44} height={44} />
      <div>
        <p className="mt-welcome-h">Welcome back.</p>
        <p className="mt-welcome-p">{lines.join(" ")}</p>
        <div className="mt-welcome-a">
          <button type="button" className="mt-btn mt-small" onClick={() => onBack(id)}>
            Back to {name} →
          </button>
          {kept > 0 && (
            <a className="mt-link" href="/office">
              Open My work
            </a>
          )}
        </div>
      </div>
    </aside>
  );
}

// ---- the year-end party -----------------------------------------------------------------------------------

/** The countdown, from December 1 until the party starts (then the party itself takes over). */
export function PartyCountdown({ compact = false }: { compact?: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 20_000);
    return () => window.clearInterval(t);
  }, []);
  const left = partyIn();
  if (left == null || partyOn() != null) return null;
  if (compact) return <p className="mt-party-line">Year-end party in {fmtLeft(left)} · Dec 19</p>;
  return (
    <aside className="mt-party" aria-label="The year-end party">
      <p className="mt-no">
        <b>YEAR-END PARTY</b> · DEC 19, 18:00 UTC
      </p>
      <p className="mt-party-left">{fmtLeft(left)}</p>
      <p className="mt-party-sub">All thirteen leaders on the stage.</p>
      <a className="mt-link" href={partyIcs()} download="agentfloor-party.ics">
        Add it to my calendar
      </a>
    </aside>
  );
}

/** During the party: confetti and a "live" tag. */
export function PartyOverlay() {
  const [pieces] = useState(() =>
    Array.from({ length: 70 }, (_, k) => ({
      left: Math.random() * 100,
      delay: Math.random() * 6,
      dur: 4.5 + Math.random() * 4,
      color: ["#FFC864", "#FF5DA2", "#6EE7F9", "#A78BFA", "#34D399", "#FFFFFF"][k % 6],
      rot: Math.random() * 360,
    })),
  );
  return (
    <>
      <div className="mt-confetti" aria-hidden="true">
        {pieces.map((p, k) => (
          <i key={k} style={{ left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, transform: `rotate(${p.rot}deg)` }} />
        ))}
      </div>
      <p className="mt-live">
        <span /> The year-end party is on · all thirteen leaders
      </p>
    </>
  );
}
