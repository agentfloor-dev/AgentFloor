// Onchain Desk data via Octio (octio.xyz): a wallet's whole portfolio with look-alike fakes marked (Tobias), the
// chain at a glance with TVL and stablecoins (Viktor), and the US macro calendar (Lukas). Public data only.
import { useEffect, useState } from "react";
import { icsCalendar, toCsv } from "../../shared/commerce";
import { short } from "../../shared/onchainplus";
import { actualText, OCTIO_CHAIN_NAME, OCTIO_CHAINS, OCTIO_HOME, pct, usdShort, type MacroRes, type OctioChain, type PortfolioRes, type PulseRes } from "../../shared/octio";
import { api, ApiFailure } from "../api";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore } from "../store";

const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");
const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function Via({ readAt, stale, what }: { readAt?: string; stale?: boolean; what?: string }) {
  return (
    <p className="muted small octio-via">
      <a href={OCTIO_HOME} target="_blank" rel="noopener noreferrer">
        via Octio
      </a>
      {what ? ` · ${what}` : ""}
      {readAt ? ` · read ${when(readAt)}` : ""}
      {stale ? " · Octio couldn't be read just now, so this is the last answer we had" : ""}
    </p>
  );
}

// ---- Tobias: the whole portfolio ------------------------------------------------------------------------------
function PortfolioCard({ first, chain }: { first: string; chain: OctioChain | null }) {
  const visitorId = useStore((s) => s.visitorId);
  const [addr, setAddr] = useState(first);
  const [net, setNet] = useState<OctioChain>(chain ?? "robinhood");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [r, setR] = useState<PortfolioRes | null>(null);
  const [all, setAll] = useState(false);
  const go = async () => {
    setBusy(true);
    setErr("");
    try {
      const res = await api.octioPortfolio({ visitorId, address: addr.trim(), chain: net });
      setR(res);
      setAll(false);
      actions.log(`Tobias read a wallet's whole portfolio on ${OCTIO_CHAIN_NAME[net]}${res.lookalikes ? ` and marked ${res.lookalikes} look-alike token${res.lookalikes === 1 ? "" : "s"}` : ""}.`, "tobias");
    } catch (e) {
      if (e instanceof ApiFailure) actions.setQuota(e.quota);
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const listed = r?.tokens.filter((t) => t.listed) ?? [];
  const fakes = r?.tokens.filter((t) => t.lookalike) ?? [];
  const other = r?.tokens.filter((t) => !t.listed && !t.lookalike) ?? [];
  const csv = () => {
    if (!r) return;
    const rows = [["symbol", "name", "balance", "value_usd", "listed", "looks_like", "contract"], [r.native.symbol, "native", r.native.balance, r.native.valueUsd ?? "", "yes", "", ""], ...r.tokens.map((t) => [t.symbol, t.name, t.balance, t.valueUsd ?? "", t.listed ? "yes" : "no", t.lookalike ?? "", t.address])];
    downloadBlob(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }), `portfolio-${r.chain}-${short(r.address).replace("…", "-")}-${r.readAt.slice(0, 10)}.csv`);
  };
  return (
    <section className="studio-card ox2-card">
      <header>
        <b>The whole portfolio</b>
        <span className="muted small">Tobias lists every token a wallet holds on Robinhood Chain or Base, with USD values where there's a reference price, and marks look-alikes: tokens named like a real one (a fake USDG, a fake ETH) that someone sent to the wallet. Uses one of today's chats.</span>
      </header>
      <div className="result-actions commerce-row">
        <input className="addr" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x… wallet address" aria-label="Wallet address" />
        <select value={net} onChange={(e) => setNet(e.target.value as OctioChain)} aria-label="Chain">
          {OCTIO_CHAINS.map((k) => (
            <option key={k} value={k}>
              {OCTIO_CHAIN_NAME[k]}
            </option>
          ))}
        </select>
        <button type="button" className="btn primary small" disabled={busy || !/^0x[0-9a-fA-F]{40}$/.test(addr.trim())} onClick={() => void go()}>
          {busy ? "Reading…" : "Read it"}
        </button>
      </div>
      {r && (
        <>
          <div className="octio-stats">
            <div>
              <b>{usdShort(r.totalUsd)}</b>
              <span>priced value</span>
            </div>
            <div>
              <b>{r.found}</b>
              <span>tokens found</span>
            </div>
            <div className={fakes.length ? "bad" : ""}>
              <b>{r.lookalikes}</b>
              <span>look-alikes</span>
            </div>
            <div>
              <b>{r.unlisted}</b>
              <span>not on the list</span>
            </div>
          </div>
          {fakes.length > 0 && (
            <div className="ox2-verdict warn">
              <span className="ox2-badge">Look-alikes</span>
              <p>
                {fakes.length === 1 ? "One token is" : `${fakes.length} tokens are`} named like {[...new Set(fakes.map((t) => t.lookalike))].join(", ")} but {fakes.length === 1 ? "isn't" : "aren't"} the real one. Don't try to sell or swap {fakes.length === 1 ? "it" : "them"}, and don't open a site named in {fakes.length === 1 ? "its" : "their"} name: that's how these drain wallets. You can just ignore them.
              </p>
            </div>
          )}
          <div className="restock-table">
            <table>
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Balance</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{r.native.symbol} (native)</td>
                  <td>{r.native.balance}</td>
                  <td>{usdShort(r.native.valueUsd)}</td>
                </tr>
                {listed.map((t) => (
                  <tr key={t.address}>
                    <td title={t.address}>
                      {t.symbol}
                      {t.shares ? <span className="muted small"> · {t.shares} shares</span> : null}
                    </td>
                    <td>{t.balance}</td>
                    <td>{usdShort(t.valueUsd)}</td>
                  </tr>
                ))}
                {fakes.map((t) => (
                  <tr key={t.address} className="octio-fake">
                    <td title={t.address}>
                      {t.symbol} <span className="octio-tag">looks like {t.lookalike}</span>
                    </td>
                    <td>{t.balance}</td>
                    <td className="muted">none</td>
                  </tr>
                ))}
                {(all ? other : other.slice(0, 5)).map((t) => (
                  <tr key={t.address} className="octio-other">
                    <td title={t.address}>{t.symbol}</td>
                    <td>{t.balance}</td>
                    <td className="muted">no price</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {other.length > 5 && (
            <button type="button" className="btn ghost small" onClick={() => setAll((v) => !v)}>
              {all ? "Show fewer" : `Show all ${other.length} tokens without a price`}
            </button>
          )}
          <div className="result-actions">
            <button type="button" className="btn small" onClick={csv}>
              Portfolio (.csv)
            </button>
            {r.explorer && (
              <a className="btn small ghost" href={r.explorer} target="_blank" rel="noopener noreferrer">
                Open in the explorer
              </a>
            )}
          </div>
          <Via readAt={r.readAt} stale={r.stale} what={`${OCTIO_CHAIN_NAME[r.chain]}, ${short(r.address)}. Prices are references, not quotes; tokens without one have no value shown, never a guess`} />
        </>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Viktor: the chain at a glance ----------------------------------------------------------------------------
function PulseCard({ chain }: { chain: OctioChain | null }) {
  const [net, setNet] = useState<OctioChain>(chain ?? "robinhood");
  const [r, setR] = useState<PulseRes | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    setErr("");
    api
      .octioPulse(net)
      .then((x) => live && setR(x))
      .catch((e) => live && (setR(null), setErr(errText(e))));
    return () => {
      live = false;
    };
  }, [net]);
  const up = (v: number | null) => (v == null ? "" : v >= 0 ? "up" : "down");
  return (
    <section className="studio-card ox2-card">
      <header>
        <b>The chain at a glance</b>
        <span className="muted small">Viktor's view of the whole chain: the money locked in its apps (TVL) and how it moved, the largest apps, and the stablecoins on it with how close they are to $1. Free.</span>
      </header>
      <div className="result-actions">
        {OCTIO_CHAINS.map((k) => (
          <button key={k} type="button" className={`btn small ${net === k ? "primary" : "ghost"}`} onClick={() => setNet(k)}>
            {OCTIO_CHAIN_NAME[k]}
          </button>
        ))}
      </div>
      {r && r.chain === net && (
        <>
          {r.tvl && (
            <div className="octio-stats">
              <div>
                <b>{usdShort(r.tvl.usd)}</b>
                <span>TVL</span>
              </div>
              <div className={up(r.tvl.d1)}>
                <b>{pct(r.tvl.d1)}</b>
                <span>1 day</span>
              </div>
              <div className={up(r.tvl.d7)}>
                <b>{pct(r.tvl.d7)}</b>
                <span>7 days</span>
              </div>
              <div className={up(r.tvl.d30)}>
                <b>{pct(r.tvl.d30)}</b>
                <span>30 days</span>
              </div>
            </div>
          )}
          {r.protocols.length > 0 && (
            <div className="octio-bars" aria-label="The largest apps by TVL">
              {r.protocols.map((p) => (
                <div key={p.name} className="octio-bar">
                  <span className="octio-bar-name">
                    {p.name} <span className="muted small">{p.category}</span>
                  </span>
                  <span className="octio-bar-track">
                    <i style={{ width: `${Math.max(2, Math.min(100, p.share))}%` }} />
                  </span>
                  <span className="octio-bar-val">{usdShort(p.usd)}</span>
                </div>
              ))}
            </div>
          )}
          {r.stables.length > 0 && (
            <div className="restock-table">
              <table>
                <thead>
                  <tr>
                    <th>Stablecoin</th>
                    <th>On {OCTIO_CHAIN_NAME[r.chain]}</th>
                    <th>Price</th>
                    <th>7 days</th>
                  </tr>
                </thead>
                <tbody>
                  {r.stables.map((s) => (
                    <tr key={s.symbol + s.name}>
                      <td title={`${s.name}, ${s.mechanism}`}>
                        {s.symbol}
                        <span className="octio-mech">{s.mechanism}</span>
                      </td>
                      <td>{usdShort(s.onChain)}</td>
                      <td className={s.depeg != null && Math.abs(s.depeg) >= 0.5 ? "octio-depeg" : ""}>{s.price == null ? "–" : `$${s.price.toFixed(4)}`}</td>
                      <td>{pct(s.d7)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Via readAt={r.readAt} stale={r.stale} what="DefiLlama's public numbers, as published. Apps can count the same money twice, so shares can add up to more than 100%" />
        </>
      )}
      {!r && !err && <p className="muted small">Reading…</p>}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Lukas: the macro calendar --------------------------------------------------------------------------------
const CAT_LABEL: Record<string, string> = { fed: "Fed", inflation: "Inflation", labor: "Jobs", growth: "Growth", treasury: "Treasury" };
function MacroCard() {
  const [r, setR] = useState<MacroRes | null>(null);
  const [err, setErr] = useState("");
  const [onlyHigh, setOnlyHigh] = useState(false);
  useEffect(() => {
    let live = true;
    api
      .octioCalendar()
      .then((x) => live && setR(x))
      .catch((e) => live && setErr(errText(e)));
    return () => {
      live = false;
    };
  }, []);
  const events = (r?.events ?? []).filter((e) => !onlyHigh || e.importance === "high");
  const past = events.filter((e) => e.released).slice(-4);
  const next = events.filter((e) => !e.released);
  const ics = () => {
    const text = icsCalendar(next.map((e) => ({ date: e.dateEt, uid: `octio-${e.id}`, title: `${e.timeEt ? `${e.timeEt} ET · ` : ""}${e.name}`, description: `${CAT_LABEL[e.category] ?? e.category}, ${e.importance} importance${e.period ? `, for ${e.period}` : ""}. From the agency's own calendar, via Octio (octio.xyz). Facts, not advice.` })));
    downloadBlob(new Blob([text], { type: "text/calendar;charset=utf-8" }), "us-macro-calendar.ics");
    actions.log("Lukas put the next US macro events in a calendar file.", "lukas");
  };
  const row = (e: MacroRes["events"][number]) => (
    <li key={e.id} className={`octio-ev ${e.importance}`}>
      <span className="octio-ev-date">
        {new Date(`${e.dateEt}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}
        {e.timeEt ? <small>{e.timeEt} ET</small> : null}
      </span>
      <span className="octio-ev-what">
        <b>{e.name}</b>
        <span className="muted small">
          {CAT_LABEL[e.category] ?? e.category}
          {e.period ? ` · for ${e.period}` : ""}
          {e.actual.length ? ` · ${e.actual.map(actualText).join(", ")}` : ""}
        </span>
      </span>
      <span className={`octio-imp ${e.importance}`}>{e.importance}</span>
    </li>
  );
  return (
    <section className="studio-card ox2-card">
      <header>
        <b>US macro calendar</b>
        <span className="muted small">Lukas keeps the dates that move markets: Fed rate decisions, inflation (CPI, PPI, PCE), the jobs report, GDP and Treasury auctions, with the actual numbers once they're out. From the agencies' own calendars. Free.</span>
      </header>
      {r && (
        <>
          <div className="result-actions">
            <button type="button" className={`btn small ${onlyHigh ? "ghost" : "primary"}`} onClick={() => setOnlyHigh(false)}>
              All
            </button>
            <button type="button" className={`btn small ${onlyHigh ? "primary" : "ghost"}`} onClick={() => setOnlyHigh(true)}>
              Only the big ones
            </button>
          </div>
          {next.length > 0 && (
            <>
              <b className="small">Coming up</b>
              <ul className="octio-evs">{next.slice(0, 10).map(row)}</ul>
            </>
          )}
          {past.length > 0 && (
            <>
              <b className="small">Just out</b>
              <ul className="octio-evs">{past.map(row)}</ul>
            </>
          )}
          {!next.length && !past.length && <p className="small">Nothing on the calendar for these weeks.</p>}
          <div className="result-actions">
            {next.length > 0 && (
              <button type="button" className="btn small" onClick={ics}>
                Add to my calendar (.ics)
              </button>
            )}
          </div>
          <Via readAt={r.readAt} stale={r.stale} what="times in New York (ET). Never a forecast; facts, not advice" />
        </>
      )}
      {!r && !err && <p className="muted small">Reading…</p>}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

/** The Octio cards. `wallet`/`chain`: the first wallet or token in the kit, when it's on a chain Octio reads. */
export function OctioCards({ wallet, chain }: { wallet?: string; chain: string | null }) {
  const key = (OCTIO_CHAINS as readonly string[]).includes(chain ?? "") ? (chain as OctioChain) : null;
  return (
    <>
      <div className="ox2-head octio-head">
        <span>VIA OCTIO</span> Wallets, the chain and the macro calendar
      </div>
      <PortfolioCard first={wallet ?? ""} chain={key} />
      <PulseCard chain={key} />
      <MacroCard />
    </>
  );
}
