// Ping pong in the break room: you against one of the team, first to 7, on the table seen from above. Your paddle is
// on the left (mouse, touch, or the arrow keys / W and S); theirs follows the ball as well as their level allows.
// A win is sent to the server, where it counts on the weekly leaderboard (a few a day).
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { OPPONENTS, PINGPONG, type PingPongRes } from "../../shared/pingpong";
import { TEAM_BY_ID } from "../../shared/team";
import { api, ApiFailure } from "../api";
import { Avatar } from "../components/bits";
import { useStore } from "../store";

export const usePingPong = create<{ open: boolean }>(() => ({ open: false }));
export const pingPongUi = { open: () => usePingPong.setState({ open: true }), close: () => usePingPong.setState({ open: false }) };

const W = 640, H = 380, PAD_H = 64, PAD_W = 10, BALL = 7;

type Opp = (typeof OPPONENTS)[number];
interface Over {
  you: number;
  them: number;
  res?: PingPongRes;
  err?: string;
}

function Table({ opp, onOver }: { opp: Opp; onOver: (o: { you: number; them: number; hits: number; ms: number }) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState({ you: 0, them: 0 });
  useEffect(() => {
    const cv = ref.current!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext("2d")!;
    const st = { you: H / 2, them: H / 2, bx: W / 2, by: H / 2, vx: 0, vy: 0, sYou: 0, sThem: 0, hits: 0, wait: 1.2, serveTo: -1 as 1 | -1, keys: 0, pointer: null as number | null, started: performance.now(), done: false };
    const serve = () => {
      st.bx = W / 2;
      st.by = H / 2;
      const ang = (Math.random() - 0.5) * 0.7;
      const sp = 300;
      st.vx = Math.cos(ang) * sp * st.serveTo;
      st.vy = Math.sin(ang) * sp;
    };
    const point = (toYou: boolean) => {
      if (toYou) st.sYou++;
      else st.sThem++;
      setScore({ you: st.sYou, them: st.sThem });
      st.serveTo = toYou ? 1 : -1;
      st.vx = st.vy = 0;
      st.wait = 1;
      if (st.sYou >= PINGPONG.target || st.sThem >= PINGPONG.target) {
        st.done = true;
        window.setTimeout(() => onOver({ you: st.sYou, them: st.sThem, hits: st.hits, ms: Math.round(performance.now() - st.started) }), 700);
      }
    };
    const move = (ev: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      st.pointer = ((ev.clientY - r.top) / r.height) * H;
    };
    const key = (down: boolean) => (ev: KeyboardEvent) => {
      const k = ev.key.toLowerCase();
      const dir = k === "arrowup" || k === "w" ? -1 : k === "arrowdown" || k === "s" ? 1 : 0;
      if (!dir) return;
      ev.preventDefault();
      st.pointer = null;
      st.keys = down ? dir : st.keys === dir ? 0 : st.keys;
    };
    const kd = key(true), ku = key(false);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerdown", move);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    let last = performance.now();
    let raf = 0;
    const clamp = (v: number) => Math.max(PAD_H / 2, Math.min(H - PAD_H / 2, v));
    const tick = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      // your paddle
      if (st.pointer != null) st.you += (clamp(st.pointer) - st.you) * Math.min(1, dt * 18);
      else st.you = clamp(st.you + st.keys * 460 * dt);
      // theirs: follows where the ball is going, as well as their level allows
      const coming = st.vx > 0;
      const aim = coming ? st.by + st.vy * ((W - 30 - st.bx) / Math.max(60, st.vx)) * opp.read : H / 2;
      const target = Math.max(PAD_H / 2, Math.min(H - PAD_H / 2, aim));
      const maxStep = 380 * opp.speed * dt;
      st.them += Math.max(-maxStep, Math.min(maxStep, target - st.them));
      if (!st.done) {
        if (st.wait > 0) {
          st.wait -= dt;
          if (st.wait <= 0) serve();
        } else {
          st.bx += st.vx * dt;
          st.by += st.vy * dt;
          if (st.by < BALL || st.by > H - BALL) {
            st.by = st.by < BALL ? BALL : H - BALL;
            st.vy = -st.vy;
          }
          // a paddle hit: faster, and the angle follows where it hit the paddle
          const hit = (px: number, py: number, dir: 1 | -1) => {
            if ((dir === 1 ? st.vx < 0 : st.vx > 0) && Math.abs(st.bx - px) < PAD_W / 2 + BALL && Math.abs(st.by - py) < PAD_H / 2 + BALL) {
              const off = (st.by - py) / (PAD_H / 2);
              const sp = Math.min(760, Math.hypot(st.vx, st.vy) * 1.06);
              const ang = off * 0.9;
              st.vx = Math.cos(ang) * sp * dir;
              st.vy = Math.sin(ang) * sp;
              st.bx = px + dir * (PAD_W / 2 + BALL);
              st.hits++;
            }
          };
          hit(24, st.you, 1);
          hit(W - 24, st.them, -1);
          if (st.bx < -BALL) point(false);
          else if (st.bx > W + BALL) point(true);
        }
      }
      // draw: the table, the net, the paddles, the ball
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#15803D";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, W - 8, H - 8);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8, H / 2);
      ctx.lineTo(W - 8, H / 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(226,232,240,.85)";
      ctx.fillRect(W / 2 - 3, 0, 6, H);
      ctx.fillStyle = "#DC2626";
      ctx.beginPath();
      ctx.roundRect(24 - PAD_W / 2, st.you - PAD_H / 2, PAD_W, PAD_H, 5);
      ctx.fill();
      ctx.fillStyle = "#1E293B";
      ctx.beginPath();
      ctx.roundRect(W - 24 - PAD_W / 2, st.them - PAD_H / 2, PAD_W, PAD_H, 5);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,.18)";
      ctx.beginPath();
      ctx.arc(st.bx + 3, st.by + 4, BALL, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(st.bx, st.by, BALL, 0, Math.PI * 2);
      ctx.fill();
      if (st.wait > 0 && !st.done) {
        ctx.fillStyle = "rgba(255,255,255,.85)";
        ctx.font = "700 18px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(st.serveTo === 1 ? "Your serve…" : `${TEAM_BY_ID[opp.id].name} serves…`, W / 2, H / 2 - 18);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerdown", move);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opp]);
  return (
    <>
      <div className="pp-score" aria-live="polite">
        <span>
          You <b>{score.you}</b>
        </span>
        <span className="muted small">first to {PINGPONG.target}</span>
        <span>
          <b>{score.them}</b> {TEAM_BY_ID[opp.id].name}
        </span>
      </div>
      <canvas ref={ref} className="pp-table" style={{ width: "100%", aspectRatio: `${W} / ${H}`, touchAction: "none" }} aria-label={`Ping pong against ${TEAM_BY_ID[opp.id].name}`} />
      <p className="muted small">Move your paddle (red, on the left) with the mouse or your finger, or with the arrow keys or W and S.</p>
    </>
  );
}

export function PingPongDialog() {
  const open = usePingPong((s) => s.open);
  const visitorId = useStore((s) => s.visitorId);
  const [opp, setOpp] = useState<Opp | null>(null);
  const [over, setOver] = useState<Over | null>(null);
  const [round, setRound] = useState(0);
  if (!open) return null;
  const close = () => {
    setOpp(null);
    setOver(null);
    pingPongUi.close();
  };
  const finish = async (o: { you: number; them: number; hits: number; ms: number }) => {
    setOver({ you: o.you, them: o.them });
    if (o.you < PINGPONG.target || !opp) return;
    try {
      const res = await api.pingPongResult({ visitorId, opponent: opp.id, ...o });
      setOver({ you: o.you, them: o.them, res });
    } catch (err) {
      setOver({ you: o.you, them: o.them, err: err instanceof ApiFailure ? err.message : "The win couldn't be saved just now." });
    }
  };
  const won = over && over.you >= PINGPONG.target;
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && close()}>
      <section className="card modal pp-modal" role="dialog" aria-modal="true" aria-label="Ping pong in the break room">
        <header className="modal-head">
          <div>
            <h2>🏓 Ping pong in the break room</h2>
            <p className="muted small">First to {PINGPONG.target}. A win counts {PINGPONG.points} points on the weekly leaderboard ({PINGPONG.winsPerDay} wins a day count).</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        <div className="modal-body">
          {!opp ? (
            <ul className="pp-opps">
              {OPPONENTS.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => (setOpp(o), setOver(null), setRound((n) => n + 1))}>
                    <Avatar id={o.id} size={48} />
                    <span>
                      <b>
                        {TEAM_BY_ID[o.id].name} <em>{o.level}</em>
                      </b>
                      <span className="muted small">{o.line}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : over ? (
            <div className="pp-over">
              <p className="pp-final">
                {won ? "You won" : `${TEAM_BY_ID[opp.id].name} won`} {over.you}–{over.them}
              </p>
              {won && !over.res && !over.err && <p className="muted small">Saving your win…</p>}
              {over.res && (
                <p className="small">
                  {over.res.counted
                    ? `+${PINGPONG.points} points on the leaderboard (${over.res.winsToday} of ${PINGPONG.winsPerDay} wins today). Points show if you have a nickname on the leaderboard.`
                    : `That's ${PINGPONG.winsPerDay} wins today: more wins are just for fun until tomorrow.`}
                </p>
              )}
              {over.err && <p className="error small">{over.err}</p>}
              {!won && <p className="small muted">{TEAM_BY_ID[opp.id].name} wants a rematch.</p>}
              <div className="result-actions">
                <button type="button" className="btn small primary" onClick={() => (setOver(null), setRound((n) => n + 1))}>
                  Play again
                </button>
                <button type="button" className="btn small" onClick={() => (setOpp(null), setOver(null))}>
                  Pick someone else
                </button>
                <a className="btn small ghost" href="/leaderboard" target="_blank" rel="noopener">
                  Leaderboard
                </a>
              </div>
            </div>
          ) : (
            <Table key={round} opp={opp} onOver={(o) => void finish(o)} />
          )}
        </div>
      </section>
    </div>
  );
}
