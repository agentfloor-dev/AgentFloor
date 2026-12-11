// Reasons to come back: the streak pill in the top bar, the rewards panel (the daily and weekly streaks, this
// week's prize, your invite link, your share cards and today's opens) and the dialog that makes a share card.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { INVITE_TEXT, PRIZE_LABEL, REWARDS, cardShareText, inviteUrl, tgIntent, weekBonus, xIntent, type CardKind, type MyCard, type RewardsMe } from "../../shared/rewards";
import { api, ApiFailure } from "../api";
import { setDecorPrize } from "../office/arrange";
import { makeResultCard } from "../share/resultcard";
import { createShare } from "../share/share";
import { actions, useStore, type Result } from "../store";

type Target =
  | { kind: "page"; slug: string; token: string; title: string; page: "site" | "app" | "game" }
  | { kind: "poster"; image: string; sig: string; title: string }
  | { kind: "kit"; resultId: string; title: string; what: string };

interface RewardsState {
  me: RewardsMe | null;
  open: boolean;
  target: Target | null;
}
export const useRewards = create<RewardsState>(() => ({ me: null, open: false, target: null }));

let last = 0;
let inflight: Promise<void> | null = null;

// an invite link (?ref=code): kept until the visitor id is ready, then claimed once, and taken out of the address
const REF_KEY = "af-ref";
const REF_DONE = "af-ref-done";
try {
  const ref = new URLSearchParams(location.search).get("ref");
  if (ref) {
    if (/^[a-z0-9]{8}$/.test(ref) && !localStorage.getItem(REF_DONE)) localStorage.setItem(REF_KEY, ref);
    const u = new URL(location.href);
    u.searchParams.delete("ref");
    history.replaceState(history.state, "", `${u.pathname}${u.search}${u.hash}`);
  }
} catch {
  /* no storage */
}
async function claimInvite() {
  let code: string | null = null;
  try {
    code = localStorage.getItem(REF_KEY);
    if (!code || localStorage.getItem(REF_DONE)) return;
  } catch {
    return;
  }
  const { visitorId } = useStore.getState();
  if (!visitorId) return;
  try {
    localStorage.setItem(REF_DONE, "1");
    localStorage.removeItem(REF_KEY);
  } catch {
    /* no storage */
  }
  const r = await api.refClaim(visitorId, code).catch(() => null);
  if (!r?.ok) return;
  actions.toast(`Welcome! You came through an invite, so you get ${r.welcome} extra team ${r.welcome === 1 ? "task" : "tasks"} today.`);
  await api.quota(visitorId).then((q) => actions.setQuota(q), () => undefined);
}

/** What a result is, in a few words, for its kit card. */
export function kitWhat(r: Result): string {
  switch (r.extra?.kind) {
    case "launch": return "launch kit";
    case "commerce": return "store kit";
    case "creative": return "video kit";
    case "onchain": return "chain kit";
    case "agent": return "agent kit";
    case "support": return "support kit";
    case "finance": return "finance kit";
    case "people": return "people kit";
    case "legal": return "legal kit";
    case "podcast": return "podcast episode";
    case "events": return "event kit";
    case "datadesk": return "data kit";
    case "game": return "game kit";
    case "app": return "app plan";
    case "site": return "website plan";
    case "analysis": return "data analysis";
    case "deck": return "slide deck";
    case "workbook": return "spreadsheet";
    case "prospects": return "prospect list";
    case "board": return "advisor review";
    default: return r.meeting ? "meeting notes" : "team result";
  }
}

export const rewardsUi = {
  async refresh(force = false) {
    const visitorId = useStore.getState().visitorId;
    if (!visitorId || (!force && Date.now() - last < 15_000)) return inflight ?? undefined;
    last = Date.now();
    inflight = api.rewards(visitorId).then(
      (me) => {
        useRewards.setState({ me });
        setDecorPrize(me.decor);
      },
      () => {
        // the panel still opens (as a fresh start) when the server can't be reached
        if (!useRewards.getState().me)
          useRewards.setState({
            me: {
              streak: { days: 0, today: false, best: 0, next: REWARDS.streakDays },
              week: { days: 0, need: REWARDS.weekDays, weeks: 0, counted: false, best: 0, points: weekBonus(1) },
              invite: { code: "", joined: 0, counted: 0, today: 0 },
              prize: null,
              decor: false,
              views: { today: 0, cap: REWARDS.viewsPerDay },
              cards: [],
              nick: null,
            },
          });
      },
    );
    await inflight;
    inflight = null;
  },
  open: () => (useRewards.setState({ open: true }), void rewardsUi.refresh(true)),
  close: () => useRewards.setState({ open: false }),
  cardPage: (slug: string, token: string, title: string, page: "site" | "app" | "game") => useRewards.setState({ target: { kind: "page", slug, token, title: title.slice(0, 80), page } }),
  cardPoster: (image: string, sig: string, title: string) => useRewards.setState({ target: { kind: "poster", image, sig, title: title.slice(0, 80) } }),
  cardKit: (r: Result) => useRewards.setState({ target: { kind: "kit", resultId: r.id, title: r.title.slice(0, 120), what: kitWhat(r) } }),
  closeCard: () => useRewards.setState({ target: null }),
};
if (import.meta.env.DEV) (window as unknown as { __rewardsUi?: typeof rewardsUi }).__rewardsUi = rewardsUi;

/** The streak in the top bar (and a medal while you hold a prize). */
export function StreakPill() {
  const me = useRewards((s) => s.me);
  const quota = useStore((s) => s.quota);
  const visitorId = useStore((s) => s.visitorId);
  // anything that used a unit may have marked today
  useEffect(() => void rewardsUi.refresh(), [quota]);
  // arrived through an invite link: claim it once the visitor id is ready
  useEffect(() => void claimInvite(), [visitorId]);
  const days = me?.streak.days ?? 0;
  const title = me
    ? `${days ? `${days}-day streak${me.streak.today ? "" : ": use the office today to keep it"}` : "Start a streak: use the office today"}. ${me.streak.next} more ${me.streak.next === 1 ? "day" : "days"} to the next bonus.${me.prize ? ` You're last week's ${PRIZE_LABEL[me.prize.rank]}: double limits this week.` : ""}`
    : "Your streak and rewards";
  return (
    <button type="button" className={`streak-pill${me?.streak.today ? " lit" : ""}`} onClick={rewardsUi.open} title={title} aria-label={title}>
      <span aria-hidden="true">🔥</span>
      <b>{days}</b>
      {me?.prize && <span className="streak-prize" aria-hidden="true">{["", "🥇", "🥈", "🥉"][me.prize.rank]}</span>}
    </button>
  );
}

function copy(text: string) {
  void navigator.clipboard.writeText(text).then(
    () => actions.toast("Link copied."),
    () => actions.toast(text),
  );
}

function PostButtons({ url, text }: { url: string; text: string }) {
  return (
    <>
      <a className="btn small primary" href={xIntent(text, url)} target="_blank" rel="noopener">Post on X</a>
      <a className="btn small" href={tgIntent(text, url)} target="_blank" rel="noopener">Telegram</a>
      <button type="button" className="btn small" onClick={() => copy(url)}>Copy link</button>
    </>
  );
}

/** The panel behind the pill. */
export function RewardsDialog() {
  const open = useRewards((s) => s.open);
  const me = useRewards((s) => s.me);
  const visitorId = useStore((s) => s.visitorId);
  if (!open) return null;
  const days = me?.streak.days ?? 0;
  const inWeek = days % REWARDS.streakDays || (days ? REWARDS.streakDays : 0);
  const remove = (c: MyCard) => void api.cardDelete(visitorId, c.id).then(() => rewardsUi.refresh(true), () => actions.toast("Couldn't take it down just now."));
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && rewardsUi.close()}>
      <section className="card modal rewards" role="dialog" aria-modal="true" aria-label="Your rewards">
        <header className="modal-head">
          <div>
            <h2>🔥 Your rewards</h2>
            <p className="muted small">Your streaks, this week's prize, your invite link and the cards you've shared.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={rewardsUi.close}>×</button>
        </header>
        <div className="modal-body">
          {!me ? (
            <p className="muted">Loading…</p>
          ) : (
            <>
              <h3 className="rw-h">Daily streak</h3>
              <div className="rw-days" aria-label={`${inWeek} of ${REWARDS.streakDays} days`}>
                {Array.from({ length: REWARDS.streakDays }, (_, i) => (
                  <span key={i} className={i < inWeek ? "on" : ""}>{i < inWeek ? "✓" : i + 1}</span>
                ))}
              </div>
              <p className="small">
                {days ? <><b>{days} {days === 1 ? "day" : "days"}</b> in a row{me.streak.today ? ", and today counts." : ". Use the office today to keep it going."}</> : "Use the office today to start a streak."}{" "}
                Every {REWARDS.streakDays} days in a row: <b>+{REWARDS.streakPoints} leaderboard points</b>, <b>{REWARDS.streakTasks} extra task</b> that day, and a 🔥 streak badge next to your name on the leaderboard. Best so far: {me.streak.best}.
              </p>

              <h3 className="rw-h">Weekly streak</h3>
              <div className="rw-days rw-week" aria-label={`${Math.min(me.week.days, me.week.need)} of ${me.week.need} days this week`}>
                {Array.from({ length: me.week.need }, (_, i) => (
                  <span key={i} className={i < me.week.days ? "on" : ""}>{i < me.week.days ? "✓" : i + 1}</span>
                ))}
              </div>
              <p className="small">
                {me.week.counted ? (
                  <>This week counts: <b>{me.week.weeks} {me.week.weeks === 1 ? "week" : "weeks"} in a row</b>, and it paid <b>+{weekBonus(me.week.weeks)} points</b>. </>
                ) : (
                  <>
                    {me.week.weeks ? <><b>{me.week.weeks} {me.week.weeks === 1 ? "week" : "weeks"} in a row.</b> </> : null}
                    Use the office on {me.week.need - Math.min(me.week.days, me.week.need)} more {me.week.need - me.week.days === 1 ? "day" : "days"} this week for <b>+{me.week.points} points</b>.{" "}
                  </>
                )}
                A week counts when you use the office on {REWARDS.weekDays} of its days (Monday to Sunday, UTC). Each week in a row pays more: +{REWARDS.weekPoints}, +{REWARDS.weekPoints * 2}, up to +{REWARDS.weekPoints * REWARDS.weekMaxTimes} a week. Best so far: {me.week.best}.
              </p>

              <h3 className="rw-h">Invite someone</h3>
              <p className="small">
                Send your link to someone new. When they give the team their <b>first task</b>, you get <b>+{REWARDS.refPoints} points</b> (up to {REWARDS.refPerDay} people a day count), and they get <b>{REWARDS.refWelcomeTasks} extra team task</b> on their first day. People on your own network don't count.
                {!me.nick && " Points need a leaderboard nickname."}
              </p>
              {me.invite.code ? (
                <>
                  <div className="result-actions">
                    <PostButtons url={inviteUrl(location.origin, me.invite.code)} text={INVITE_TEXT} />
                  </div>
                  <p className="muted small">
                    {me.invite.joined ? `${me.invite.joined} came through your link, ${me.invite.counted} gave the team a task.` : "Nobody has come through your link yet."}
                  </p>
                </>
              ) : (
                <p className="muted small">Your link isn't ready just now. Try again in a moment.</p>
              )}

              <h3 className="rw-h">Weekly prize</h3>
              {me.prize ? (
                <p className="small rw-prize">
                  {["", "🥇", "🥈", "🥉"][me.prize.rank]} You finished <b>{PRIZE_LABEL[me.prize.rank]}</b> on last week's leaderboard. Until Monday you get <b>double limits</b> on tasks, images and the studios, a medal on the leaderboard, and the winner's podium and gold tree for your office (Arrange).
                </p>
              ) : (
                <p className="small">
                  The week's top {REWARDS.prizePlaces} on the <a href="/leaderboard" target="_blank" rel="noopener">leaderboard</a> get double limits for the next week, a medal next to their name, and decor only they can place: the winner's podium and a gold tree.
                  {me.decor && " You've won before, so the prize decor is already yours."}
                  {!me.nick && " Join the leaderboard with a nickname to take part."}
                </p>
              )}

              <h3 className="rw-h">Your share cards</h3>
              <p className="small">
                Every website, app, game, poster and kit can get its own card to post. When someone else opens one, you get <b>+{REWARDS.viewPoints} points</b> (up to {REWARDS.viewsPerDay} people a day count). Today: <b>{me.views.today}</b> of {me.views.cap}.
                {!me.nick && " Points need a leaderboard nickname."}
              </p>
              {me.cards.length === 0 ? (
                <p className="muted small">No cards yet. Look for 📣 Share card on a result, a published page or one of Pablo's pictures.</p>
              ) : (
                <ul className="rw-cards">
                  {me.cards.map((c) => (
                    <li key={c.id}>
                      <div>
                        <b>{c.title}</b>
                        <span className="muted small"> · {c.views} {c.views === 1 ? "open" : "opens"}</span>
                      </div>
                      <span className="result-actions">
                        <PostButtons url={c.url} text={cardShareText(c.kind, c.title)} />
                        <button type="button" className="btn small danger" onClick={() => remove(c)}>Take down</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

/** Make a share card for a page, a poster or a kit. */
export function ShareCardDialog() {
  const target = useRewards((s) => s.target);
  const visitorId = useStore((s) => s.visitorId);
  const results = useStore((s) => s.results);
  const me = useRewards((s) => s.me);
  const [title, setTitle] = useState("");
  const [nickIn, setNickIn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ url: string } | null>(null);

  useEffect(() => {
    if (!target) return;
    setTitle(target.title);
    setError("");
    setDone(null);
    setNickIn("");
    void rewardsUi.refresh(true);
  }, [target]);

  if (!target) return null;
  const kind: CardKind = target.kind === "page" ? target.page : target.kind === "poster" ? "poster" : "kit";
  const what = target.kind === "kit" ? target.what : undefined;
  const nick = me?.nick ?? null;

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      let name = nick;
      if (!name && nickIn.trim()) name = (await api.joinBoard(visitorId, nickIn.trim())).nick;
      const t = target.kind === "poster" ? title.trim() : target.title;
      const og = await makeResultCard({ kind, title: t, nick: name, what, picture: target.kind === "poster" ? target.image : undefined });
      if (!og) throw new Error("The card picture couldn't be drawn in this browser.");
      let res;
      if (target.kind === "page") res = await api.cardPage({ visitorId, slug: target.slug, token: target.token, og });
      else if (target.kind === "poster") res = await api.cardPoster({ visitorId, title: t, image: target.image, sig: target.sig, og });
      else {
        const r = results.find((x) => x.id === target.resultId);
        if (!r) throw new Error("That result isn't here any more.");
        const link = await createShare(r, 30, false);
        res = await api.cardKit({ visitorId, shareId: link.id, token: link.token, what: target.what, og });
      }
      setDone({ url: res.url });
      void rewardsUi.refresh(true);
    } catch (err) {
      setError(err instanceof ApiFailure || err instanceof Error ? err.message : "Couldn't make the card just now. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const shown = target.kind === "poster" ? title : target.title;
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && rewardsUi.closeCard()}>
      <section className="card modal share-card" role="dialog" aria-modal="true" aria-label="Make a share card">
        <header className="modal-head">
          <div>
            <h2>📣 Share card</h2>
            <p className="muted small">A page of its own, with a picture that shows up when you post the link on X or Telegram.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={rewardsUi.closeCard}>×</button>
        </header>
        <div className="modal-body">
          {done ? (
            <>
              <p>
                The card for <b>{shown}</b> is ready. When someone else opens it, you get +{REWARDS.viewPoints} points on the leaderboard (up to {REWARDS.viewsPerDay} people a day).
              </p>
              <div className="result-actions">
                <PostButtons url={done.url} text={cardShareText(kind, shown, what)} />
                <a className="btn small" href={done.url} target="_blank" rel="noopener">Open the card</a>
              </div>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {target.kind === "poster" ? (
                <>
                  <img className="contest-enter-img" src={target.image} alt="Your picture" />
                  <label className="small">
                    Title
                    <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} required />
                  </label>
                </>
              ) : (
                <p>
                  <b>{target.title}</b>
                  {target.kind === "kit" ? ` gets a card that links to a read-only copy of this ${target.what} (online for 30 days).` : " gets a card that links to it."}
                </p>
              )}
              {me === null ? (
                <p className="muted small">Checking your nickname…</p>
              ) : nick ? (
                <p className="muted small">It says it's by <b>{nick}</b>, your leaderboard nickname.</p>
              ) : (
                <label className="small">
                  A nickname for the card and the leaderboard (optional; without one it says "a visitor" and opens don't earn points)
                  <input value={nickIn} minLength={3} maxLength={20} onChange={(e) => setNickIn(e.target.value)} placeholder="3 to 20 characters" />
                </label>
              )}
              <p className="muted small">Up to {REWARDS.cardsPerDay} new cards a day. Anyone with the link can see it; you can take it down any time from 🔥 Your rewards.</p>
              {error && <p className="error small">{error}</p>}
              <div className="result-actions">
                <button type="submit" className="btn small primary" disabled={busy || me === null || (target.kind === "poster" && !title.trim())}>
                  {busy ? "Making it…" : "Make the card"}
                </button>
                <button type="button" className="btn small" onClick={rewardsUi.closeCard}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
