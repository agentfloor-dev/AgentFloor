import { useEffect, useRef, useState } from "react";
import { resetProgress, TEAM_SIZE, useProgress } from "../progress/progress";
import { BADGES, DAILY_XP_CAP, levelProgress, MAX_LEVEL, UNLOCKS, XP } from "../progress/xp";

export function LevelPill() {
  const p = useProgress((s) => s.p);
  const { level, into, span } = levelProgress(p.xp);
  const pct = span ? Math.round((into / span) * 100) : 100;
  return (
    <button
      type="button"
      className="level-pill"
      onClick={() => useProgress.setState({ open: true })}
      title="Your office level and badges"
      aria-label={`Office level ${level}. Open trophies and unlocks.`}
    >
      <span className="lvl">Lv {level}</span>
      <span className="xpbar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
    </button>
  );
}

export function TrophyModal() {
  const open = useProgress((s) => s.open);
  const p = useProgress((s) => s.p);
  const wallArt = useProgress((s) => s.wallArt);
  if (!open) return null;
  const { level, into, span } = levelProgress(p.xp);
  const close = () => useProgress.setState({ open: false });
  const next = UNLOCKS.find((u) => u.level > level);
  const earned = BADGES.filter((b) => p.badges[b.id]).length;
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && close()}>
      <section className="card modal trophy-modal" role="dialog" aria-modal="true" aria-label="Trophies and office upgrades">
        <header className="modal-head">
          <div className="big-level" aria-hidden="true">{level}</div>
          <div>
            <h2>Office level {level}{level >= MAX_LEVEL ? " (max)" : ""}</h2>
            <p className="muted small">
              {span ? `${into} / ${span} XP to level ${level + 1}` : `${p.xp} XP in total. The office is fully upgraded!`}
              {next ? ` · Next: ${next.emoji} ${next.name}` : ""}
            </p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>×</button>
        </header>
        <div className="modal-body">
          <div className="xpbar big" aria-hidden="true">
            <span style={{ width: `${span ? Math.round((into / span) * 100) : 100}%` }} />
          </div>
          <div className="stat-row">
            <span>🔥 <b>{p.streak}</b>-day streak</span>
            <span>⚡ <b>{p.dayXp}</b> / {DAILY_XP_CAP} XP today</span>
            <span>🏅 <b>{earned}</b> / {BADGES.length} badges</span>
          </div>

          <h3 className="section-title">Badges</h3>
          <ul className="badge-grid">
            {BADGES.map((b) => {
              const [done, need] = b.progress(p, TEAM_SIZE);
              const got = Boolean(p.badges[b.id]);
              return (
                <li key={b.id} className={got ? "got" : ""}>
                  <span className="badge-emoji" aria-hidden="true">{b.emoji}</span>
                  <b>{b.name}</b>
                  <span className="muted small">{b.desc}</span>
                  <span className="small badge-state">{got ? `Earned ${new Date(p.badges[b.id]).toLocaleDateString()}` : `${done} / ${need}`}</span>
                </li>
              );
            })}
          </ul>

          <h3 className="section-title">Office upgrades</h3>
          <ul className="unlock-list">
            {UNLOCKS.map((u) => (
              <li key={u.level} className={u.level <= level ? "on" : ""}>
                <span className="unlock-lvl">Lv {u.level}</span>
                <span aria-hidden="true">{u.emoji}</span>
                <span>
                  {u.name} <span className="muted small">· {u.where}</span>
                  {u.level === 5 && u.level <= level && (
                    <span className="muted small"> {wallArt ? "(showing your image)" : "(open one of Pablo's images and choose “Frame on office wall”)"}</span>
                  )}
                </span>
                <span className="small">{u.level <= level ? "Unlocked" : "Locked"}</span>
              </li>
            ))}
          </ul>

          <details className="xp-help">
            <summary className="small">How to earn XP</summary>
            <p className="small muted">
              Team task {XP.task} · Meeting minutes {XP.minutes} · Document or slides {XP.doc} · Spreadsheet work {XP.data} · Image {XP.image} · Translation {XP.translation} · First
              time working with someone {XP.employee} · Daily visit {XP.visit}+ (more for streaks). Up to {DAILY_XP_CAP} XP a day. Upgrades are just for fun: every feature works at
              any level.
            </p>
          </details>
          <p className="notice small">
            Your progress is saved in this browser only. There's no account, so another browser or device starts fresh, and clearing site data resets it.{" "}
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                if (confirm("Reset your office level, XP and badges in this browser?")) resetProgress();
              }}
            >
              Reset progress
            </button>
          </p>
        </div>
      </section>
    </div>
  );
}

const CONFETTI_EVENT = "agentfloor:confetti";
/** Fire the confetti burst from anywhere (the holder milestone party). */
export function confettiBurst() {
  window.dispatchEvent(new Event(CONFETTI_EVENT));
}

/** A short confetti burst over the office on every level-up (and on a holder milestone party). */
export function Confetti() {
  const celebrate = useProgress((s) => s.celebrate);
  const [extra, setExtra] = useState(0);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const on = () => setExtra((n) => n + 1);
    window.addEventListener(CONFETTI_EVENT, on);
    return () => window.removeEventListener(CONFETTI_EVENT, on);
  }, []);
  useEffect(() => {
    if ((!celebrate && !extra) || !ref.current) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const cv = ref.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = innerWidth * dpr;
    cv.height = innerHeight * dpr;
    const ctx = cv.getContext("2d")!;
    ctx.scale(dpr, dpr);
    const colors = ["#2F5BEA", "#FFB020", "#14B8A6", "#EC4899", "#8B5CF6", "#22C55E"];
    const parts = Array.from({ length: 140 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 200,
      y: innerHeight * 0.35,
      vx: (Math.random() - 0.5) * 13,
      vy: -Math.random() * 13 - 4,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      c: colors[Math.floor(Math.random() * colors.length)],
      w: 5 + Math.random() * 5,
    }));
    let raf = 0;
    const start = performance.now();
    const tick = (ts: number) => {
      const age = (ts - start) / 1000;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const q of parts) {
        q.vy += 0.35;
        q.vx *= 0.99;
        q.x += q.vx;
        q.y += q.vy;
        q.r += q.vr;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - age / 2.4);
        ctx.translate(q.x, q.y);
        ctx.rotate(q.r);
        ctx.fillStyle = q.c;
        ctx.fillRect(-q.w / 2, -q.w / 4, q.w, q.w / 2);
        ctx.restore();
      }
      if (age < 2.4) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [celebrate, extra]);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}
