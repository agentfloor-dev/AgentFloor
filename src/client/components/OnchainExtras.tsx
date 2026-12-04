import { useEffect, useMemo, useState } from "react";
import { icsCalendar, toCsv } from "../../shared/commerce";
import { chainView, concentration, rankApprovals, revokeUrl, shortAddr, type ViewToken, type ViewTx, type ViewWallet } from "../../shared/chainview";
import { firstTable } from "../../shared/launch";
import type { BurnReport, CompareRes, CompareSide } from "../../shared/onchain";
import { TEAM_BY_ID } from "../../shared/team";
import { DEFAULT_BUCKETS, fullyUnlockedMonth, MAX_BUCKETS, parseAllocation, totalPct, unlockEvents, unlockSchedule, addMonths, type Bucket } from "../../shared/tokenomics";
import { accountUi, useAccount } from "../account/account";
import { api, ApiFailure } from "../api";
import { buildWorkbook, tablesToXlsx } from "../docs/workbook";
import { slugify } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { canvasBlob, factCard, holderChart, HOLDER_KINDS, txDiagram } from "../onchain/media";
import { ago, NEWS_HOME, TONE_LABEL, type TokenNews } from "../../shared/news";
import { services } from "../services";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { OnchainLevelUp } from "./OnchainLevelUp";
import { OctioCards } from "./OctioCards";

type Onchain = Extract<ResultExtra, { kind: "onchain" }>;

const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");
const csvBlob = (text: string) => new Blob([text], { type: "text/csv;charset=utf-8" });
const n0 = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 0 });
const n2 = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** the burn and compare routes take a chain key */
const CHAIN_KEYS: [RegExp, string][] = [[/robinhood/i, "robinhood"], [/^ethereum/i, "ethereum"], [/^base/i, "base"], [/arbitrum/i, "arbitrum"], [/optimism|op mainnet/i, "optimism"], [/polygon/i, "polygon"], [/bnb|bsc/i, "bsc"], [/avalanche/i, "avalanche"], [/gnosis/i, "gnosis"]];
const chainKey = (name: string) => CHAIN_KEYS.find(([re]) => re.test(name))?.[1] ?? null;

/** The raw chain data the desk worked from, as JSON (what's between the <chain_data> tags). */
export function chainDataJson(facts: string): string | null {
  const m = /<chain_data([^>]*)>\s*([\s\S]*?)\s*<\/chain_data>/.exec(facts);
  if (!m) return null;
  const attrs = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
  let data: unknown = m[2];
  try {
    data = JSON.parse(m[2]);
  } catch {
    /* cut short: keep the text */
  }
  return JSON.stringify({ ...attrs, data }, null, 2);
}

/** Download a canvas made by one of the desk's drawers, or show why it couldn't be made. */
export function usePicture(make: () => Promise<HTMLCanvasElement>, deps: unknown[]) {
  const [pic, setPic] = useState<{ url: string; blob: Blob } | null>(null);
  useEffect(() => {
    let live = true;
    make()
      .then((cv) => canvasBlob(cv, "image/png"))
      .then((blob) => {
        if (!live) return;
        setPic((old) => {
          if (old) URL.revokeObjectURL(old.url);
          return { url: URL.createObjectURL(blob), blob };
        });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return pic;
}

/** A chain kit: the desk's tools (holders, burns, transactions, watchlist, approvals, compare, tokenomics, fact card), then files. */
export function OnchainExtras({ r, kit }: { r: Result; kit: Onchain }) {
  const base = slugify(r.title).replace(/-+$/, "") || "chain-kit";
  const view = useMemo(() => chainView(kit.facts ?? ""), [kit.facts]);
  const sheets = kit.sections
    .map((s) => ({ s, t: firstTable(s.markdown) }))
    .filter((x) => x.t)
    .map(({ s, t }) => ({ title: s.title.slice(0, 31), ...t! }));
  const json = kit.facts ? chainDataJson(kit.facts) : null;
  const token = view.tokens[0];
  return (
    <div className="doc-extras launch-extras">
      <div className="launch-chips">
        {kit.sections.map((s) => (
          <button
            key={s.role}
            type="button"
            className="btn small ghost"
            onClick={() => {
              const first = /^##\s+(.+)$/m.exec(s.markdown)?.[1]?.trim() ?? s.title;
              const h = [...document.querySelectorAll("article.markdown h2")].find((x) => (x.textContent || "").trim() === first.replace(/[*_`]/g, ""));
              h?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            title={`By ${TEAM_BY_ID[s.who].name}`}
          >
            {s.title}
          </button>
        ))}
      </div>
      <div className="studio-media">
        {view.tokens.map((t) => (
          <HolderMap key={`h-${t.chain}-${t.address}`} t={t} readAt={view.readAt} base={base} />
        ))}
        {token && <Burns t={token} />}
        {token && <TokenNewsCard t={token} />}
        {view.txs.map((tx) => (
          <TxPicture key={tx.hash} tx={tx} base={base} />
        ))}
        {view.wallets.map((w) => (
          <Revoke key={`w-${w.chain}-${w.address}`} w={w} base={base} />
        ))}
        <Watch kit={kit} view={view} />
        <Compare first={token?.address ?? ""} />
        <Tokenomics kit={kit} base={base} token={token} />
        <FactCard r={r} kit={kit} view={view} base={base} />
        <OnchainLevelUp token={token?.address} chain={token ? chainKey(token.chain) : view.wallets[0] ? chainKey(view.wallets[0].chain) : null} />
        <OctioCards wallet={view.wallets[0]?.address} chain={view.wallets[0] ? chainKey(view.wallets[0].chain) : token ? chainKey(token.chain) : null} />
      </div>
      <div className="result-actions">
        {sheets.length > 0 && (
          <button type="button" className="btn small" onClick={async () => downloadBlob(await tablesToXlsx(sheets), `${base}.xlsx`)}>
            Tables and tokenomics (.xlsx)
          </button>
        )}
        {json && (
          <button type="button" className="btn small" onClick={() => downloadBlob(new Blob([json], { type: "application/json" }), `${base}-chain-data.json`)} title="Exactly what the desk read from the chain">
            Chain data (.json)
          </button>
        )}
      </div>
      <p className="muted small">
        {kit.chains.length ? `Read from ${kit.chains.join(", ")}. ` : ""}Read-only: Onchain Desk never signs or sends anything, and never asks for a seed phrase. This is a review of public data, not an audit and not financial advice. Use PDF or Word above for the whole kit.
      </p>
    </div>
  );
}

// ---- Ines: who holds the token ------------------------------------------------------------------------------
function HolderMap({ t, readAt, base }: { t: ViewToken; readAt: string | null; base: string }) {
  const pic = usePicture(() => holderChart(t, readAt), [t, readAt]);
  if (!t.holders.length) return null;
  const c = concentration(t.holders);
  const kind = Object.fromEntries(HOLDER_KINDS.map((k) => [k.kind, k]));
  const max = Math.max(1, ...t.holders.slice(0, 10).map((h) => h.share));
  return (
    <section className="studio-card">
      <header>
        <b>Who holds {t.symbol ?? "it"}</b>
        <span className="muted small">
          Ines's holder map, {t.chain}: top 10 hold {n2(c.top10)}%{c.top10Wallets !== c.top10 ? `, top 10 plain wallets (no pools, contracts or burn) ${n2(c.top10Wallets)}%` : ""}
          {c.burned ? `, burned ${n2(c.burned)}%` : ""}. Counted by code.
        </span>
      </header>
      <div className="holder-bars">
        {t.holders.slice(0, 10).map((h) => (
          <div key={h.address}>
            <span title={h.address}>{h.label ?? shortAddr(h.address)}</span>
            <i>
              <em style={{ width: `${(h.share / max) * 100}%`, background: kind[h.kind]?.color }} />
            </i>
            <span className="muted">{n2(h.share)}%</span>
          </div>
        ))}
      </div>
      <div className="result-actions">
        {pic && (
          <button type="button" className="btn small" onClick={() => downloadBlob(pic.blob, `${base}-holders.png`)}>
            Holder map (.png)
          </button>
        )}
        <span className="muted small">{HOLDER_KINDS.filter((k) => t.holders.slice(0, 10).some((h) => h.kind === k.kind)).map((k) => k.label).join(" · ")}</span>
      </div>
    </section>
  );
}

// ---- Viktor: burns and supply ----------------------------------------------------------------------------------
function Burns({ t }: { t: ViewToken }) {
  const key = chainKey(t.chain);
  const [rep, setRep] = useState<BurnReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!key) return null;
  const read = async () => {
    setBusy(true);
    setErr("");
    try {
      setRep(await api.onchainBurns(key, t.address));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const max = Math.max(1, ...(rep?.byDay ?? []).map((d) => d.amount));
  return (
    <section className="studio-card">
      <header>
        <b>Burns and supply</b>
        <span className="muted small">Viktor counts what sits in the burn addresses (0x…dEaD and 0x0) and, where the chain allows, the burns day by day for the last 30 days.</span>
      </header>
      {rep ? (
        <>
          <div className="burn-total">
            <b>{n0(rep.burned)}</b>
            <span className="muted small">
              {rep.symbol ?? "tokens"} burned, {n2(rep.burnedPct)}% of {n0(rep.totalSupply)}
            </span>
          </div>
          {rep.byDay?.length ? (
            <div className="holder-bars">
              {rep.byDay.map((d) => (
                <div key={d.day}>
                  <span>{d.day}</span>
                  <i>
                    <em style={{ width: `${(d.amount / max) * 100}%`, background: "#EA580C" }} />
                  </i>
                  <span className="muted">{n0(d.amount)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted small">{rep.byDay ? "No burns in the last 30 days." : "This chain's public node doesn't allow reading the day-by-day history; the total above is exact."}</p>
          )}
          <p className="muted small">Read {new Date(rep.readAt).toLocaleString()}. <a href={rep.explorer} target="_blank" rel="noopener noreferrer">Explorer</a></p>
        </>
      ) : (
        <div className="result-actions">
          <button type="button" className="btn small" disabled={busy} onClick={read}>
            {busy ? "Counting…" : "Count the burns"}
          </button>
          <span className="muted small">Read live; no limit used.</span>
        </div>
      )}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Paparazzi: verified news about the token -------------------------------------------------------------------
function TokenNewsCard({ t }: { t: ViewToken }) {
  const [news, setNews] = useState<TokenNews | null>(null);
  useEffect(() => {
    let live = true;
    api
      .newsToken({ address: t.address, symbol: t.symbol, name: t.name })
      .then((n) => live && !n.off && setNews(n))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [t.address, t.symbol, t.name]);
  if (!news) return null;
  const sym = (t.symbol ?? "").toUpperCase();
  return (
    <section className="studio-card">
      <header>
        <b>In the news</b>
        <span className="muted small">
          Verified stories about {t.symbol ?? "this token"} from our partner newsroom Paparazzi, with each story's trust score and how many outlets reported it. News, not a buy or sell signal.
        </span>
      </header>
      {news.alerts.map((a) => (
        <p key={a.id} className="news-alert small">
          <b>Alert</b> {a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a> : a.title}
          {a.body ? <span className="muted"> · {a.body}</span> : null}
        </p>
      ))}
      {news.stories.length ? (
        <ul className="news-list">
          {news.stories.map((s) => {
            const tone = s.assets.find((x) => x.symbol === sym)?.tone;
            return (
              <li key={s.id}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.headline}
                </a>
                <span className="muted small">
                  {ago(s.publishedAt)}
                  {s.trust != null ? ` · trust ${s.trust}/100` : ""} · {s.sources} source{s.sources === 1 ? "" : "s"}
                  {tone ? <em className={`tone ${tone}`}>{TONE_LABEL[tone]}</em> : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        !news.alerts.length && <p className="muted small">No verified stories about {t.symbol ?? "this token"} right now.</p>
      )}
      <p className="muted small">
        News via <a href={NEWS_HOME} target="_blank" rel="noopener noreferrer">Paparazzi</a>. The desk read these stories too.
      </p>
    </section>
  );
}

// ---- Ines: a transaction as a picture ----------------------------------------------------------------------------
function TxPicture({ tx, base }: { tx: ViewTx; base: string }) {
  const pic = usePicture(() => txDiagram(tx), [tx]);
  if (!tx.transfers.length) return null;
  return (
    <section className="studio-card">
      <header>
        <b>The transaction, drawn</b>
        <span className="muted small">
          Ines's diagram of {shortAddr(tx.hash)} on {tx.chain}: {tx.transfers.length} movement{tx.transfers.length === 1 ? "" : "s"}, who sent what to whom.
        </span>
      </header>
      {pic && <img className="frames-sheet" src={pic.url} alt="Who sent what to whom in this transaction" />}
      <div className="result-actions">
        {pic && (
          <button type="button" className="btn small" onClick={() => downloadBlob(pic.blob, `${base}-transaction.png`)}>
            Diagram (.png)
          </button>
        )}
        {tx.explorer && (
          <a className="btn small ghost" href={tx.explorer} target="_blank" rel="noopener noreferrer">
            Explorer ↗
          </a>
        )}
      </div>
    </section>
  );
}

// ---- Tobias: approvals to revoke --------------------------------------------------------------------------------------
function Revoke({ w, base }: { w: ViewWallet; base: string }) {
  const list = rankApprovals(w.approvals);
  return (
    <section className="studio-card">
      <header>
        <b>Approvals to review</b>
        <span className="muted small">
          Tobias's list for {shortAddr(w.address)} on {w.chain}: {list.length ? `${list.length} open approval${list.length === 1 ? "" : "s"}, riskiest first` : "no open approvals in the data"}
          {w.flags.length ? `. Flags on this wallet: ${w.flags.join(", ")}` : ""}.
        </span>
      </header>
      {list.length > 0 && (
        <div className="restock-table">
          <table>
            <thead>
              <tr>
                <th>Token</th>
                <th>Spender</th>
                <th>Amount</th>
                <th>Why</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, 15).map((a, i) => (
                <tr key={i} className={a.risky.length ? "now" : a.unlimited ? "soon" : ""}>
                  <td>{a.token}</td>
                  <td title={a.spender}>{a.label ?? shortAddr(a.spender)}</td>
                  <td>{a.unlimited ? "Unlimited" : a.amount}</td>
                  <td className="nowrap">{a.risky.length ? a.risky.join(", ") : a.unlimited ? "Unlimited" : a.label ? "" : "Unknown spender"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="result-actions">
        <a className="btn small" href={revokeUrl(w.chainId, w.address)} target="_blank" rel="noopener noreferrer">
          Review and revoke ↗
        </a>
        {list.length > 0 && (
          <button type="button" className="btn small ghost" onClick={() => downloadBlob(csvBlob(toCsv([["Token", "Token address", "Spender", "Spender label", "Amount", "Risk"], ...list.map((a) => [a.token, a.tokenAddress, a.spender, a.label ?? "", a.unlimited ? "unlimited" : a.amount, a.risky.join("; ")])], true)), `${base}-approvals.csv`)}>
            Approvals (.csv)
          </button>
        )}
      </div>
      <p className="muted small">Revoking happens in your own wallet, on revoke.cash or the chain's explorer: the desk never asks you to sign anything here. Revoking costs a small network fee.</p>
    </section>
  );
}

// ---- Viktor: a watchlist on a schedule ------------------------------------------------------------------------------------
function Watch({ kit, view }: { kit: Onchain; view: ReturnType<typeof chainView> }) {
  const account = useAccount((s) => s.account);
  const [saved, setSaved] = useState(false);
  const addrs = [...view.tokens.map((t) => t.address), ...view.wallets.map((w) => w.address)].filter((a) => /^0x[a-fA-F0-9]{40}$/.test(a));
  const unique = [...new Set(addrs.map((a) => a.toLowerCase()))].slice(0, 3);
  if (!unique.length) return null;
  const save = async () => {
    if (!account) {
      accountUi.open();
      return;
    }
    const hour = (new Date().getUTCHours() + 1) % 24;
    const ok = await accountUi.saveSchedule({ kind: "watch", title: `Watch ${kit.subject}`.slice(0, 80), prompt: `${unique.join(" ")}${view.tokens[0] ? ` on ${view.tokens[0].chain}` : ""}`, who: "viktor", cadence: "daily", hour, day: 1, web: false });
    if (ok) {
      setSaved(true);
      actions.toast("Viktor will check these every day and leave a note in your results when something changes.");
    } else actions.toast(useAccount.getState().error || "That schedule couldn't be saved.");
  };
  return (
    <section className="studio-card">
      <header>
        <b>Watch it every day</b>
        <span className="muted small">Viktor checks {unique.map(shortAddr).join(", ")} once a day and writes what changed: a new owner, new tokens minted, holders moving, liquidity pulled, new approvals.</span>
      </header>
      <div className="result-actions">
        <button type="button" className="btn small" disabled={saved} onClick={() => void save()}>
          {saved ? "Watching ✓" : account ? "Watch with Viktor" : "Sign in to watch"}
        </button>
        <span className="muted small">A schedule in your account (up to 5); manage it under Account.</span>
      </div>
    </section>
  );
}

// ---- Nadia and Ines: two tokens side by side -------------------------------------------------------------------------------
const COMPARE_ROWS: [string, (s: CompareSide) => string][] = [
  ["Chain", (s) => s.chain ?? "–"],
  ["Name", (s) => [s.name, s.symbol].filter(Boolean).join(" · ") || "–"],
  ["Supply", (s) => s.totalSupply ?? "–"],
  ["Owner", (s) => (s.ownershipRenounced ? "Renounced" : s.owner ? shortAddr(s.owner) : "No owner function")],
  ["Upgradeable", (s) => (s.upgradeable == null ? "–" : s.upgradeable ? "Yes" : "No")],
  ["Owner powers", (s) => (s.powers.length ? s.powers.join(", ") : "None found")],
  ["Risk flags", (s) => (s.riskFlags == null ? "Not checked on this chain" : s.riskFlags.length ? s.riskFlags.join(", ") : "None found")],
  ["Buy / sell tax", (s) => (s.buyTax == null && s.sellTax == null ? "–" : `${s.buyTax ?? "?"}% / ${s.sellTax ?? "?"}%`)],
  ["Holders", (s) => (s.holders == null ? "–" : n0(s.holders))],
  ["Top 10 hold", (s) => (s.top10Share == null ? "–" : `${n2(s.top10Share)}%`)],
  ["Liquidity", (s) => (s.liquidityUsd == null ? "–" : `$${n0(s.liquidityUsd)}${s.liquidityLocked ? " (locked)" : ""}`)],
  ["Source verified", (s) => (s.sourceVerified == null ? "–" : s.sourceVerified ? "Yes" : "No")],
];

function Compare({ first }: { first: string }) {
  const visitorId = useStore((s) => s.visitorId);
  const [a, setA] = useState(first);
  const [b, setB] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<CompareRes | null>(null);
  const [err, setErr] = useState("");
  const ok = (x: string) => /^0x[a-fA-F0-9]{40}$/.test(x.trim());
  const go = async () => {
    setBusy(true);
    setErr("");
    try {
      setRes(await api.onchainCompare({ visitorId, a: a.trim(), b: b.trim() }));
      actions.log("Nadia and Ines put two tokens side by side.", "nadia");
    } catch (e) {
      if (e instanceof ApiFailure) actions.setQuota(e.quota);
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="studio-card">
      <header>
        <b>Two tokens side by side</b>
        <span className="muted small">Nadia and Ines read both from the chain: owner powers, taxes, holders and liquidity in one table. Facts only. Uses one of today's chats.</span>
      </header>
      <div className="result-actions commerce-row">
        <input className="addr" value={a} onChange={(e) => setA(e.target.value)} placeholder="0x… token A" aria-label="Token A" />
        <input className="addr" value={b} onChange={(e) => setB(e.target.value)} placeholder="0x… token B" aria-label="Token B" />
        <button type="button" className="btn primary small" disabled={busy || !ok(a) || !ok(b)} onClick={go}>
          {busy ? "Reading…" : "Compare"}
        </button>
      </div>
      {res && (
        <div className="restock-table">
          <table>
            <thead>
              <tr>
                <th />
                <th>{res.a.symbol ?? shortAddr(res.a.address)}</th>
                <th>{res.b.symbol ?? shortAddr(res.b.address)}</th>
              </tr>
            </thead>
            <tbody>
              {res.a.error || res.b.error ? (
                <tr>
                  <td>Note</td>
                  <td>{res.a.error ?? ""}</td>
                  <td>{res.b.error ?? ""}</td>
                </tr>
              ) : null}
              {COMPARE_ROWS.map(([k, f]) => (
                <tr key={k}>
                  <td className="nowrap">{k}</td>
                  <td>{res.a.error ? "–" : f(res.a)}</td>
                  <td>{res.b.error ? "–" : f(res.b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {res && <p className="muted small">Read {new Date(res.readAt).toLocaleString()}. Automated checks can miss things; this isn't a verdict on either token.</p>}
      {err && <p className="studio-err small">{err}</p>}
    </section>
  );
}

// ---- Felipe: tokenomics you can move --------------------------------------------------------------------------------------------
function Tokenomics({ kit, base, token }: { kit: Onchain; base: string; token?: ViewToken }) {
  const fromKit = useMemo(() => parseAllocation(kit.sections.find((s) => s.role === "tokenomics")?.markdown ?? ""), [kit]);
  const [buckets, setBuckets] = useState<Bucket[]>(() => fromKit ?? DEFAULT_BUCKETS);
  const supplyGuess = Number(String(token?.totalSupply ?? "").replace(/,/g, "")) || 1_000_000_000;
  const [supply, setSupply] = useState(supplyGuess);
  const [launch, setLaunch] = useState(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  const symbol = token?.symbol ?? "tokens";
  const months = Math.min(120, Math.max(24, fullyUnlockedMonth(buckets) + 6));
  const rows = unlockSchedule(buckets, supply, months);
  const sum = totalPct(buckets);
  const set = (i: number, k: keyof Bucket, v: string) => setBuckets(buckets.map((b, j) => (j === i ? { ...b, [k]: k === "name" ? v.slice(0, 40) : Math.max(0, Number(v) || 0) } : b)));
  const W = 600, H = 160;
  const path = rows.map((r, i) => `${i ? "L" : "M"}${((i / months) * W).toFixed(1)},${(H - (r.pct / 100) * H).toFixed(1)}`).join(" ");
  const sheet = async () => {
    const b0 = 3; // first bucket row (row 2 is the total supply)
    const spec = {
      title: `Tokenomics: ${kit.subject}`,
      sheets: [
        {
          name: "Allocation",
          columns: [{ header: "Bucket", width: 26 }, { header: "Share", format: "percent" as const }, { header: "Tokens", format: "number" as const, width: 18 }, { header: "At launch", format: "percent" as const }, { header: "Cliff (months)", format: "number" as const }, { header: "Vesting (months)", format: "number" as const }, { header: "Tokens at launch", format: "number" as const, width: 18 }],
          rows: [["Total supply", "100%", String(supply), "", "", "", ""], ...buckets.map((b, i) => [b.name, `${b.pct}%`, `=B${b0 + i}*$C$2`, `${b.tgePct}%`, String(b.cliffMonths), String(b.vestMonths), `=C${b0 + i}*D${b0 + i}`])],
        },
        {
          name: "Unlocks",
          columns: [{ header: "Month", format: "number" as const }, { header: "Date", width: 12 }, ...buckets.map((b) => ({ header: b.name.slice(0, 40), format: "number" as const, width: 16 })), { header: "Total unlocked", format: "number" as const, width: 18 }, { header: "Share of supply", format: "percent" as const }],
          rows: rows.map((r, i) => {
            const last = String.fromCharCode(67 + buckets.length - 1);
            return [String(r.month), addMonths(launch, r.month), ...r.byBucket.map((v) => String(Math.round(v))), `=SUM(C${i + 2}:${last}${i + 2})`, `${(r.pct).toFixed(4)}%`];
          }),
        },
      ],
      notes: "Felipe's tokenomics from AgentFloor's Onchain Desk. Tokens unlock linearly each month after the cliff. A design to discuss, not a promise and not financial advice.",
    };
    const { blob } = await buildWorkbook(spec);
    downloadBlob(blob, `${base}-tokenomics.xlsx`);
  };
  return (
    <section className="studio-card">
      <header>
        <b>Tokenomics you can move</b>
        <span className="muted small">{fromKit ? "Felipe's allocation from the kit" : "A starting allocation"}: change any share, cliff or vesting and the unlock schedule follows. Worked out by code.</span>
      </header>
      <div className="result-actions commerce-row">
        <label className="small">
          Supply <input type="number" min={1} value={supply} onChange={(e) => setSupply(Math.max(1, Number(e.target.value) || 1))} />
        </label>
        <label className="small">
          Launch <input type="date" value={launch} onChange={(e) => setLaunch(e.target.value)} />
        </label>
      </div>
      <div className="restock-table">
        <table className="tokenomics">
          <thead>
            <tr>
              <th>Bucket</th>
              <th>Share %</th>
              <th>At launch %</th>
              <th>Cliff (mo)</th>
              <th>Vesting (mo)</th>
              <th>Tokens</th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((b, i) => (
              <tr key={i}>
                <td>
                  <input value={b.name} onChange={(e) => set(i, "name", e.target.value)} aria-label="Bucket name" />
                </td>
                {(["pct", "tgePct", "cliffMonths", "vestMonths"] as const).map((k) => (
                  <td key={k}>
                    <input type="number" min={0} max={k === "pct" || k === "tgePct" ? 100 : 120} value={b[k]} onChange={(e) => set(i, k, e.target.value)} aria-label={k} />
                  </td>
                ))}
                <td className="nowrap">{n0((supply * b.pct) / 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="result-actions">
        {buckets.length < MAX_BUCKETS && (
          <button type="button" className="btn small ghost" onClick={() => setBuckets([...buckets, { name: "New bucket", pct: 0, tgePct: 0, cliffMonths: 0, vestMonths: 12 }])}>
            + Bucket
          </button>
        )}
        {buckets.length > 2 && (
          <button type="button" className="btn small ghost" onClick={() => setBuckets(buckets.slice(0, -1))}>
            − Last bucket
          </button>
        )}
        <span className={`small ${Math.abs(sum - 100) > 0.01 ? "studio-err" : "muted"}`}>Shares add up to {n2(sum)}%{Math.abs(sum - 100) > 0.01 ? ": make them 100%" : ""}</span>
      </div>
      <svg className="unlock-chart" viewBox={`-30 -10 ${W + 40} ${H + 34}`} role="img" aria-label="Share of supply unlocked over time">
        {[0, 25, 50, 75, 100].map((p) => (
          <g key={p}>
            <line x1={0} x2={W} y1={H - (p / 100) * H} y2={H - (p / 100) * H} stroke="currentColor" opacity={0.12} />
            <text x={-6} y={H - (p / 100) * H + 4} textAnchor="end" fontSize={10} fill="currentColor" opacity={0.6}>
              {p}%
            </text>
          </g>
        ))}
        <path d={path} fill="none" stroke="#F59E0B" strokeWidth={2.5} />
        {[0, Math.round(months / 2), months].map((m) => (
          <text key={m} x={(m / months) * W} y={H + 18} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.6}>
            {m === 0 ? "Launch" : `Month ${m}`}
          </text>
        ))}
      </svg>
      <p className="muted small">
        {n2(rows[0].pct)}% unlocked at launch, {n2(rows[Math.min(12, months)].pct)}% after a year, everything by month {fullyUnlockedMonth(buckets)}.
      </p>
      <div className="result-actions">
        <button type="button" className="btn small" disabled={Math.abs(sum - 100) > 0.01} onClick={() => void sheet()}>
          Tokenomics sheet (.xlsx)
        </button>
        <button type="button" className="btn small ghost" disabled={Math.abs(sum - 100) > 0.01} onClick={() => downloadBlob(new Blob([icsCalendar(unlockEvents(buckets, launch, supply, symbol))], { type: "text/calendar;charset=utf-8" }), `${base}-unlocks.ics`)}>
          Unlock dates (.ics)
        </button>
      </div>
    </section>
  );
}

// ---- Mei: a fact card to share, and the kit for beginners -----------------------------------------------------------------------------
function factsFor(view: ReturnType<typeof chainView>, subject: string) {
  const t = view.tokens[0], w = view.wallets[0], tx = view.txs[0];
  const rows: [string, string][] = [];
  const flags: string[] = [];
  const good: string[] = [];
  let title = subject, subtitle = "";
  if (t) {
    title = [t.name, t.symbol && `(${t.symbol})`].filter(Boolean).join(" ") || subject;
    subtitle = `${t.chain} · ${shortAddr(t.address)}`;
    const c = concentration(t.holders);
    rows.push(["Supply", t.totalSupply ?? "–"], ["Owner", t.ownershipRenounced ? "Renounced" : t.owner ? shortAddr(t.owner) : "No owner function"], ["Holders", t.holderCount == null ? "–" : n0(t.holderCount)]);
    if (t.holders.length) rows.push(["Top 10 hold", `${n2(c.top10)}%`]);
    if (t.liquidityUsd != null) rows.push(["Liquidity", `$${n0(t.liquidityUsd)}`]);
    if (t.buyTax != null || t.sellTax != null) rows.push(["Buy / sell tax", `${t.buyTax ?? "?"}% / ${t.sellTax ?? "?"}%`]);
    flags.push(...t.riskFlags, ...t.powers.filter((p) => !/burn function/.test(p)));
    if (t.upgradeable) flags.push("the contract can be upgraded to new code");
    if (c.top10Wallets > 50) flags.push(`the top 10 wallets hold ${n2(c.top10Wallets)}%`);
    if (t.ownershipRenounced) good.push("ownership is renounced");
    if (t.sourceVerified) good.push("the source code is verified");
    if (c.burned > 0) good.push(`${n2(c.burned)}% sits in a burn address`);
  } else if (w) {
    title = `Wallet ${shortAddr(w.address)}`;
    subtitle = w.chain;
    rows.push(["Balance", w.native ?? "–"], ["Open approvals", String(w.approvals.length)], ["Unlimited", String(w.approvals.filter((a) => a.unlimited).length)]);
    flags.push(...w.flags, ...rankApprovals(w.approvals).filter((a) => a.risky.length).map((a) => `approval to a flagged spender (${a.token})`));
    if (!w.approvals.length) good.push("no open token approvals");
  } else if (tx) {
    title = `Transaction ${shortAddr(tx.hash)}`;
    subtitle = tx.chain;
    rows.push(["Status", tx.status ?? "–"], ["From", tx.from ? shortAddr(tx.from) : "–"], ["To", tx.to ? shortAddr(tx.to) : "–"], ["Value", tx.value ?? "–"], ["Fee", tx.fee ?? "–"], ["Movements", String(tx.transfers.length)]);
    if (tx.status === "failed") flags.push("the transaction failed");
  }
  return { title, subtitle, rows: rows.slice(0, 8), flags: [...new Set(flags)].slice(0, 6), reassurances: good.slice(0, 5) };
}

function FactCard({ r, kit, view, base }: { r: Result; kit: Onchain; view: ReturnType<typeof chainView>; base: string }) {
  const busy = useStore((s) => s.running || !!s.meeting) || !services.docs;
  const facts = useMemo(() => factsFor(view, kit.subject), [view, kit.subject]);
  const has = facts.rows.length > 0;
  const pic = usePicture(() => factCard({ ...facts, readAt: view.readAt }), [facts, view.readAt]);
  return (
    <section className="studio-card">
      <header>
        <b>Fact card and plain words</b>
        <span className="muted small">Mei puts the facts and red flags on one image to share, never a buy or sell call, and can rewrite the whole kit for someone new to crypto.</span>
      </header>
      {has && pic && <img className="fact-card" src={pic.url} alt={`Fact card: ${facts.title}`} />}
      <div className="result-actions">
        {has && pic && (
          <button type="button" className="btn small" onClick={() => downloadBlob(pic.blob, `${base}-fact-card.png`)}>
            Fact card (.png)
          </button>
        )}
        <button type="button" className="btn small ghost" disabled={busy} onClick={() => void services.docs?.onchainBeginner(r.id)}>
          Explain it for a beginner (Mei)
        </button>
        <span className="muted small">The rewrite is a team task.</span>
      </div>
    </section>
  );
}
