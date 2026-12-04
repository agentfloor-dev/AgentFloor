// agentfloor.works/standup: the daily standup as a short clip. The speakers stand in a row in the meeting corner;
// each says their line in turn (a speech bubble, the speaker bobbing), with the lines as captions below. Past days
// stay for two weeks.
import { useEffect, useMemo, useRef, useState } from "react";
import { dayName, lineSeconds, type Standup, type StandupRes } from "../../shared/standup";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { api } from "../api";
import { drawCharacter } from "../office/draw";
import { PageTop } from "./PageTop";
import "./ledger.css";

const W = 960, H = 360;

function Stage({ s, at, playing }: { s: Standup; at: number; playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cast = useMemo(() => {
    const ids: EmployeeId[] = [];
    for (const l of s.lines) if (!ids.includes(l.who)) ids.push(l.who);
    return ids;
  }, [s]);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * dpr;
    cv.height = H * dpr;
    let raf = 0;
    const draw = (now: number) => {
      const ctx = cv.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // the meeting corner: a warm wall, a whiteboard, the floor
      ctx.fillStyle = "#F4EFE6";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#E7DCCB";
      ctx.fillRect(0, H - 70, W, 70);
      // the whiteboard, top left (the speech bubble sits top right)
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#D6CBB8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(24, 22, 250, 96, 10);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillStyle = "#13203F";
      ctx.font = "700 20px 'Space Grotesk', Inter, sans-serif";
      ctx.fillText("DAILY STANDUP", 42, 54);
      ctx.font = "600 13px Inter, sans-serif";
      ctx.fillStyle = "#5B5346";
      ctx.fillText(dayName(s.day), 42, 78);
      ctx.fillStyle = "#0F766E";
      ctx.fillText(`${s.lines.length} lines · about a minute`, 42, 100);
      const cur = s.lines[at]?.who;
      const gap = Math.min(150, (W - 120) / Math.max(1, cast.length));
      const x0 = W / 2 - (gap * (cast.length - 1)) / 2;
      const t = now / 1000;
      cast.forEach((id, i) => {
        const x = x0 + i * gap;
        const talking = playing && id === cur;
        ctx.save();
        ctx.translate(x, H - 30);
        ctx.scale(2.6, 2.6);
        ctx.fillStyle = "rgba(60,45,20,.16)";
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 3.4, 0, 0, Math.PI * 2);
        ctx.fill();
        drawCharacter(ctx, 0, 0, TEAM_BY_ID[id], { facing: i < cast.length / 2 ? "+x" : "+y", sitting: false, walkPhase: 0, working: false, t, jump: talking ? Math.abs(Math.sin(t * 6)) * 1.5 : 0, talk: talking });
        ctx.restore();
        if (id === cur) {
          ctx.fillStyle = "#13203F";
          ctx.font = "800 13px Inter, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(TEAM_BY_ID[id].name.toUpperCase(), x, H - 8);
        }
      });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [s, at, playing, cast]);
  return <canvas ref={ref} className="su-stage" style={{ width: "100%", aspectRatio: `${W} / ${H}` }} aria-hidden="true" />;
}

export function StandupApp() {
  const [res, setRes] = useState<StandupRes | null>(null);
  const [day, setDay] = useState<string | undefined>(() => new URLSearchParams(location.search).get("day") ?? undefined);
  const [error, setError] = useState(false);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    document.title = "The daily standup · AgentFloor";
    let stop = false;
    let timer = 0;
    const load = () =>
      api.standup(day).then(
        (r) => {
          if (stop) return;
          setRes(r);
          setError(false);
          setAt(0);
          // today's is still being written: look again shortly
          if (r.writing) timer = window.setTimeout(load, 8000);
        },
        () => !stop && setError(true),
      );
    void load();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [day]);

  const s = res?.standup ?? null;
  // play: each line for its reading time, then the next
  useEffect(() => {
    if (!playing || !s) return;
    const line = s.lines[at];
    if (!line) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => {
      if (at + 1 >= s.lines.length) {
        setPlaying(false);
        setAt(s.lines.length - 1);
      } else setAt(at + 1);
    }, lineSeconds(line.text) * 1000);
    return () => window.clearTimeout(id);
  }, [playing, at, s]);

  const cur = s?.lines[at];
  return (
    <div className="ledger">
      <PageTop />
      <main className="ledger-main su-main">
        <p className="ct-kicker su-kicker">☕ EVERY MORNING, 00:00 UTC</p>
        <h1>The daily standup</h1>
        <p className="ledger-lead">Every morning the team stands up for a minute and says what happened in the office yesterday: what visitors built, the jobs done, the contest and what we shipped. Counted from the office's own numbers.</p>
        {error && <p className="ledger-note">The standup couldn't load just now.</p>}
        {res?.writing && <p className="ledger-note">Jason is gathering everyone for today's standup. One moment…</p>}
        {s && (
          <section className="su-clip" aria-label={`The standup for ${dayName(s.day)}`}>
            <div className="su-frame">
              <Stage s={s} at={at} playing={playing} />
              {cur && (
                <p className="su-bubble" aria-live="polite">
                  <b>{TEAM_BY_ID[cur.who].name}</b>
                  {cur.text}
                </p>
              )}
            </div>
            <div className="su-controls">
              <button
                type="button"
                className="btn primary small"
                onClick={() => {
                  if (!playing && at >= s.lines.length - 1) setAt(0);
                  setPlaying(!playing);
                }}
              >
                {playing ? "Pause" : at > 0 && at < s.lines.length - 1 ? "Resume" : "▶ Play the standup"}
              </button>
              <span className="su-dots" aria-hidden="true">
                {s.lines.map((_, i) => (
                  <i key={i} className={i === at ? "on" : i < at ? "done" : ""} />
                ))}
              </span>
            </div>
            <ol className="su-lines">
              {s.lines.map((l, i) => (
                <li key={i} className={i === at ? "on" : ""}>
                  <button type="button" onClick={() => (setAt(i), setPlaying(false))}>
                    <b>{TEAM_BY_ID[l.who].name}</b>
                    <span className="muted"> · {TEAM_BY_ID[l.who].role}</span>
                    <span className="su-text">{l.text}</span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="ledger-sub">
              About {dayName(s.facts.about)}: {s.facts.visitors} visitors, {s.facts.tasks} tasks, {s.facts.sites} websites, {s.facts.kits} kits, {s.facts.images} pictures
              {s.facts.jobsDone.length ? `, ${s.facts.jobsDone.length} jobs from the board` : ""}. Lines written by AI from these numbers.
            </p>
          </section>
        )}
        {res && res.days.length > 1 && (
          <section aria-labelledby="past-h">
            <h2 id="past-h">Earlier standups</h2>
            <div className="su-days">
              {res.days.map((d) => (
                <button key={d} type="button" className={`btn small ${(s?.day ?? "") === d ? "primary" : "ghost"}`} onClick={() => (setDay(d), setPlaying(false), history.replaceState(null, "", `/standup?day=${d}`))}>
                  {dayName(d)}
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
