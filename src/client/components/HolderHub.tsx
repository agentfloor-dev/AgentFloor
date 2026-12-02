import { useEffect, useState } from "react";
import { PARTNERS, STREAK_DAYS, STREAK_NAME, STREAK_TAG, TIER_FACTOR, TIER_NAME } from "../../shared/holder";
import { api, ApiFailure } from "../api";
import { holderUi, useHolder } from "../holder/holder";
import { actions, useStore } from "../store";

const fmt = (s: string | number | null | undefined) => (s === null || s === undefined ? "–" : Number(s).toLocaleString("en-US"));
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

const PERKS: { what: string; holder: string; supporter: string }[] = [
  { what: "Daily limits for tasks, images and websites", holder: `${TIER_FACTOR[1]}×`, supporter: `${TIER_FACTOR[2]}×` },
  { what: "The best AI in light mode (App Studio stays open)", holder: "✓", supporter: "✓" },
  { what: "MCP keys from your account: bigger limits", holder: `${TIER_FACTOR[1]}×`, supporter: `${TIER_FACTOR[2]}×` },
  { what: "Holder-only furniture for your own office", holder: "✓", supporter: "✓" },
  { what: "\"Built by a holder\" on pages you publish", holder: "✓", supporter: "✓" },
  { what: "The Holder Lounge (walk in with your avatar)", holder: "✓", supporter: "✓" },
  { what: "Formal wear and a gold name tag", holder: "✓", supporter: "✓" },
  { what: "Theo, the holder-only senior strategist", holder: "✓", supporter: "✓" },
  { what: "Vote on what comes next (one wallet, one vote)", holder: "✓", supporter: "✓" },
];

function Status() {
  const { status, busy, error } = useHolder();
  const [pickerReady, setPickerReady] = useState<boolean | null>(null);
  useEffect(() => {
    void holderUi.pickerReady().then(setPickerReady);
  }, []);
  const busyText = busy === "connect" ? "Waiting for your wallet…" : busy === "sign" ? "Sign the message in your wallet…" : busy === "check" ? "Reading the chain…" : "";
  if (!status) return <p className="muted">Loading…</p>;
  if (!status.live) return <p className="muted">Holder verification opens once $AGFL is live.</p>;
  if (!status.address) {
    return (
      <div className="hh-connect">
        <ul className="hh-steps">
          <li>
            <b>Sign a message with your wallet.</b> It's free: no transaction, no approval, nothing leaves your wallet.
          </li>
          <li>
            <b>We read your $AGFL balance</b> on Robinhood Chain. Tokens count once you've held them for {status.holdHours} hours.
          </li>
          <li>
            <b>One wallet unlocks up to 3 browsers</b> (say, your phone and your laptop).
          </li>
        </ul>
        <div className="hh-connect-row">
          {pickerReady ? (
            <button type="button" className="btn primary" disabled={!!busy} onClick={() => void holderUi.connect("picker")}>
              {busyText || "Connect wallet"}
            </button>
          ) : (
            holderUi.hasWallet() && (
              <button type="button" className="btn primary" disabled={!!busy || pickerReady === null} onClick={() => void holderUi.connect("browser")}>
                {busyText || "Connect wallet"}
              </button>
            )
          )}
        </div>
        {pickerReady ? (
          <p className="muted small">MetaMask, Coinbase Wallet, Rabby and more. On a computer you can also scan a QR code with your phone wallet.</p>
        ) : (
          pickerReady === false && !holderUi.hasWallet() && <p className="muted small">No wallet in this browser? Open agentfloor.works in your wallet app's browser (MetaMask, Rabby, Coinbase Wallet and others), or install a wallet extension.</p>
        )}
        {error && <p className="hh-error">{error}</p>}
      </div>
    );
  }
  const held = Number(status.balance ?? 0), now = Number(status.balanceNow ?? 0);
  const waiting = status.tier === 0 && now >= status.mins.holder;
  return (
    <div className="hh-status">
      <div className="hh-row">
        <span className={`hh-tier t${status.tier}`}>{status.tier ? TIER_NAME[status.tier] : "Not yet"}</span>
        {status.partner && (
          <a className="hh-partner" href={status.partner.url} target="_blank" rel="noopener noreferrer" title={`Holds at least 0.1% of the ${status.partner.symbol} supply`}>
            {status.partner.name} Partner
          </a>
        )}
        <span className="hh-addr" title={status.address}>
          {short(status.address)}
        </span>
      </div>
      <p className="hh-bal">
        <b>{fmt(held)} AGFL</b> counts · {fmt(now)} AGFL in the wallet now
      </p>
      {waiting && (
        <p className="hh-note">
          Your tokens count once you've held them for {status.holdHours} hours. We re-check automatically, so just come back later.
        </p>
      )}
      {status.tier > 0 && <Streak days={status.streakDays ?? 0} />}
      {status.partner && (
        <p className="hh-note">
          Partner perks from {status.partner.symbol}: Holder-tier limits while this wallet keeps at least 0.1% of its supply. They don't stack with AGFL tiers: you get whichever is higher.
        </p>
      )}
      {status.tier === 0 && !waiting && (
        <p className="hh-note">
          Hold at least {fmt(status.mins.holder)} AGFL for {status.holdHours} hours to unlock Holder perks{PARTNERS.length ? `, or 0.1% of a partner token (${PARTNERS.map((p) => p.symbol).join(", ")})` : ""}.
        </p>
      )}
      {status.tier === 1 && <p className="hh-note">{fmt(status.mins.supporter)} AGFL or more makes you a Supporter (3× limits).</p>}
      <div className="hh-actions">
        <button type="button" className="btn small ghost" disabled={!!busy} onClick={() => void holderUi.connect("picker")}>
          {busyText || "Verify again"}
        </button>
        <button type="button" className="btn small ghost" disabled={!!busy} onClick={() => void holderUi.unlink()}>
          Disconnect
        </button>
      </div>
      {error && <p className="hh-error">{error}</p>}
      <Burn />
    </div>
  );
}

/** The hold streak: days kept without a break, the next badge, and what each one gives. */
function Streak({ days }: { days: number }) {
  const next = STREAK_DAYS.find((d) => d > days);
  const level = days >= 180 ? 3 : days >= 90 ? 2 : days >= 30 ? 1 : 0;
  return (
    <div className="hh-streak">
      <div className="hh-row">
        {level > 0 && (
          <span className="hh-badge" style={{ background: STREAK_TAG[level as 1 | 2 | 3].bg, color: STREAK_TAG[level as 1 | 2 | 3].fg }}>
            {STREAK_NAME[level as 1 | 2 | 3]}
          </span>
        )}
        <span className="hh-streak-days">
          <b>{days}</b> day{days === 1 ? "" : "s"} holding
        </span>
      </div>
      <div className="hh-streak-bar" aria-hidden="true">
        {STREAK_DAYS.map((d) => (
          <i key={d} className={days >= d ? "on" : ""} style={{ left: `${(d / 180) * 100}%` }} title={`${d} days`} />
        ))}
        <em style={{ width: `${Math.min(100, (days / 180) * 100)}%` }} />
      </div>
      <p className="muted small">
        {next ? `${next - days} more day${next - days === 1 ? "" : "s"} to the ${next}-day badge. ` : "Every streak badge unlocked. "}
        30 days: a bronze name tag. 90 days: a deeper tag and a seat on the Holder Lounge sofa (stop on it with your avatar). 180 days: the darkest tag. Counted from your first verification; a check below the minimum resets it.
      </p>
    </div>
  );
}

/** Burn for more: paste a burn you made yourself; we only read it from the chain. */
function Burn() {
  const status = useHolder((s) => s.status);
  const [tx, setTx] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const pack = status?.burn;
  if (!status?.address || !pack) return null;
  const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
  const claim = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.holderBurn({ visitorId: useStore.getState().visitorId, tx: tx.trim() });
      setMsg({ ok: true, text: `Done: ${r.burned} $AGFL burned, +${r.tasks} tasks for today.` });
      setTx("");
      try {
        actions.setQuota(await api.quota(useStore.getState().visitorId));
      } catch {
        /* the pill updates on the next request */
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiFailure ? err.message : "That didn't work. Please try again." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="hh-burn">
      <summary>Burn for more tasks</summary>
      <ol className="hh-steps">
        <li>
          In <b>your own wallet</b> ({short(status.address)}), send $AGFL on Robinhood Chain to the burn address <code>0x000000000000000000000000000000000000dEaD</code>. Every {pack.packAgfl.toLocaleString("en-US")} $AGFL is one pack: <b>+{pack.packTasks} tasks today</b> (up to {pack.maxPacks} packs per burn).
        </li>
        <li>Paste the transaction hash here once it's confirmed (within 48 hours).</li>
      </ol>
      <div className="hh-connect-row">
        <input className="hh-tx" placeholder="0x… transaction hash" value={tx} onChange={(e) => setTx(e.target.value)} spellCheck={false} />
        <button type="button" className="btn small primary" disabled={busy || !/^0x[0-9a-fA-F]{64}$/.test(tx.trim())} onClick={() => void claim()}>
          {busy ? "Reading the chain…" : "Claim"}
        </button>
      </div>
      {msg && <p className={msg.ok ? "hh-ok" : "hh-error"}>{msg.text}</p>}
      <p className="muted small">
        AgentFloor never asks you to sign a transaction, and never asks you to send tokens anywhere except the burn address above. Burned tokens can never move again; every burn shows in the <a href="/token" target="_blank" rel="noopener">burn report</a>.
      </p>
    </details>
  );
}

function Vote() {
  const { poll, status, busy } = useHolder();
  if (!poll) return <p className="muted small">No vote is open right now. Holders will pick the next feature or new hire here.</p>;
  const total = poll.counts.reduce((a, b) => a + b, 0);
  const canVote = !!status && status.tier > 0 && !poll.closed;
  return (
    <div className="hh-poll">
      <p className="hh-q">{poll.question}</p>
      {poll.options.map((o, i) => {
        const pct = total ? Math.round((poll.counts[i] / total) * 100) : 0;
        return (
          <button key={o} type="button" className={`hh-opt${poll.mine === i ? " mine" : ""}`} disabled={!canVote || !!busy} onClick={() => void holderUi.vote(poll.id, i)}>
            <span className="fill" style={{ width: `${pct}%` }} />
            <span className="lbl">{o}</span>
            <span className="n">{poll.counts[i]}</span>
          </button>
        );
      })}
      <p className="muted small">
        {poll.closed ? "This vote is closed." : canVote ? "One wallet, one vote. You can change it until the vote closes." : "Verify that you hold $AGFL to vote."}
        {poll.closesAt && !poll.closed ? ` Closes ${new Date(poll.closesAt).toLocaleDateString()}.` : ""} {total} vote{total === 1 ? "" : "s"} so far.
      </p>
    </div>
  );
}

export function HolderHub() {
  const open = useHolder((s) => s.open);
  const mins = useHolder((s) => s.status?.mins);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && holderUi.close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && holderUi.close()}>
      <section className="card modal holder-modal" role="dialog" aria-modal="true" aria-label="$AGFL holder perks">
        <header className="modal-head">
          <div>
            <h2>$AGFL holder perks</h2>
            <p className="muted small">Utility inside the office only. AgentFloor stays free for everyone.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={holderUi.close}>
            ×
          </button>
        </header>
        <div className="modal-body">
          <Status />
          <h3 className="section-title">What it unlocks</h3>
          <table className="hh-perks">
            <thead>
              <tr>
                <th />
                <th>
                  Holder
                  <span>{mins ? `${(mins.holder / 1000).toLocaleString("en-US")}k+` : ""}</span>
                </th>
                <th>
                  Supporter
                  <span>{mins ? `${(mins.supporter / 1_000_000).toLocaleString("en-US")}M+` : ""}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {PERKS.map((p) => (
                <tr key={p.what}>
                  <td>{p.what}</td>
                  <td>{p.holder}</td>
                  <td>{p.supporter}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="section-title">Holder vote</h3>
          <Vote />
          <p className="muted small hh-legal">
            Holding $AGFL gives no ownership, returns, revenue share or other rights, and perks can change. Crypto is risky. See <a href="/token" target="_blank" rel="noopener">the token page</a>.
          </p>
        </div>
      </section>
    </div>
  );
}
