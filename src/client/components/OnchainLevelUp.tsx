// Onchain Desk level 2, under every chain kit: check before you sign (Tobias), read the contract (Nadia), 30 days of
// price and volume (Viktor), linked holders and the holder snapshot (Ines). Read-only, like the rest of the desk.
import { useEffect, useRef, useState } from "react";
import { toCsv } from "../../shared/commerce";
import { CHAIN_KEYS_PLUS, chartFromGecko, EXPLORER_CHAINS, short, worstLevel, type ChartRes, type ContractRead, type LinkedRes, type SignCheck } from "../../shared/onchainplus";
import { api, ApiFailure } from "../api";
import { renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { actions, useStore } from "../store";

type ChainKey = (typeof CHAIN_KEYS_PLUS)[number];
const CHAIN_LABEL: Record<ChainKey, string> = { ethereum: "Ethereum", base: "Base", arbitrum: "Arbitrum", optimism: "OP Mainnet", polygon: "Polygon", bsc: "BNB Chain", avalanche: "Avalanche", gnosis: "Gnosis", robinhood: "Robinhood Chain" };
const errText = (err: unknown) => (err instanceof ApiFailure ? err.message : (err as Error).message || "That didn't work. Please try again.");
const LEVEL_LABEL = { danger: "Don't sign", warn: "Be careful", ok: "Looks routine", info: "Read it first" } as const;

function useCall<T>() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<T | null>(null);
  const run = async (fn: () => Promise<T>, log?: [string, Parameters<typeof actions.log>[1]]) => {
    setBusy(true);
    setErr("");
    try {
      setRes(await fn());
      if (log) actions.log(log[0], log[1]);
    } catch (e) {
      if (e instanceof ApiFailure) actions.setQuota(e.quota);
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, res, run };
}

// ---- Tobias: check before you sign ------------------------------------------------------------------------------
function SignCheckCard({ chain }: { chain: ChainKey | null }) {
  const visitorId = useStore((s) => s.visitorId);
  const [input, setInput] = useState("");
  const [to, setTo] = useState("");
  const [net, setNet] = useState<ChainKey | "">(chain ?? "");
  const call = useCall<{ check: SignCheck; chain: string }>();
  const isData = /^\s*0x[0-9a-fA-F]{8,}\s*$/.test(input) && input.trim().length !== 66;
  const c = call.res?.check;
  const lvl = c ? worstLevel(c.findings) : null;
  return (
    <section className="studio-card ox2-card">
      <header>
        <b>Check before you sign</b>
        <span className="muted small">Tobias reads a signature request or a transaction before you approve it: paste the request your wallet shows (the JSON), a message, or the transaction data (0x…). He says what it would let someone do. Nothing is signed or sent. Uses one of today's chats.</span>
      </header>
      <textarea className="ox2-input" rows={4} value={input} onChange={(e) => setInput(e.target.value)} placeholder='{"domain":{…},"primaryType":"Permit","message":{…}}  or  0x095ea7b3…' aria-label="The signature request or transaction data" spellCheck={false} />
      <div className="result-actions commerce-row">
        {isData && <input className="addr" value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x… the contract it goes to (optional)" aria-label="The contract it goes to" />}
        <select value={net} onChange={(e) => setNet(e.target.value as ChainKey | "")} aria-label="Chain">
          <option value="">Chain: from the request</option>
          {CHAIN_KEYS_PLUS.map((k) => (
            <option key={k} value={k}>
              {CHAIN_LABEL[k]}
            </option>
          ))}
        </select>
        <button type="button" className="btn primary small" disabled={call.busy || input.trim().length < 4} onClick={() => void call.run(() => api.signCheck({ visitorId, input: input.trim(), ...(isData && /^0x[0-9a-fA-F]{40}$/.test(to.trim()) ? { to: to.trim() } : {}), ...(net ? { chain: net } : {}) }), ["Tobias checked a signature request before it was signed.", "tobias"])}>
          {call.busy ? "Reading…" : "Check it"}
        </button>
      </div>
      {c && lvl && (
        <div className={`ox2-verdict ${lvl}`}>
          <span className="ox2-badge">{LEVEL_LABEL[lvl]}</span>
          <b>{c.title}</b>
          <p>{c.summary}</p>
          <table className="ox2-fields">
            <tbody>
              {c.fields.map(([k, v], i) => (
                <tr key={i}>
                  <td>{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="ox2-findings">
            {c.findings.map((f, i) => (
              <li key={i} className={f.level}>
                {f.text}
              </li>
            ))}
          </ul>
          <p className="muted small">Read on {call.res!.chain}. Decoded by code; checks can miss things. If in doubt, don't sign: a real app will still be there tomorrow.</p>
        </div>
      )}
      {call.err && <p className="studio-err small">{call.err}</p>}
    </section>
  );
}

// ---- Nadia: read the contract ---------------------------------------------------------------------------------
function ContractCard({ first, chain }: { first: string; chain: ChainKey | null }) {
  const visitorId = useStore((s) => s.visitorId);
  const [addr, setAddr] = useState(first);
  const call = useCall<ContractRead>();
  const r = call.res;
  const admin = r?.functions.filter((f) => f.kind === "admin") ?? [];
  const write = r?.functions.filter((f) => f.kind === "write") ?? [];
  const reads = r?.functions.filter((f) => f.kind === "read") ?? [];
  return (
    <section className="studio-card ox2-card">
      <header>
        <b>Read the contract</b>
        <span className="muted small">Nadia opens the verified source of any contract and explains it in plain words: what the owner or admins can do, and what anyone can. Uses one of today's chats.</span>
      </header>
      <div className="result-actions commerce-row">
        <input className="addr" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x… contract address" aria-label="Contract address" />
        <button type="button" className="btn primary small" disabled={call.busy || !/^0x[0-9a-fA-F]{40}$/.test(addr.trim())} onClick={() => void call.run(() => api.contractRead({ visitorId, address: addr.trim(), ...(chain ? { chain } : {}) }), ["Nadia read a contract's source in plain words.", "nadia"])}>
          {call.busy ? "Reading the source…" : "Read it"}
        </button>
      </div>
      {r && (
        <>
          <p className="small">
            <b>{r.name ?? short(r.address)}</b> on {r.chain} · {r.verified ? `verified (${r.source === "sourcify" ? "Sourcify" : "Blockscout"})` : "not verified"}
            {r.implementation ? ` · a proxy, reading its implementation ${short(r.implementation)}` : ""}
            {r.owner ? (r.renounced ? " · ownership renounced" : ` · owner ${short(r.owner)}`) : ""}
          </p>
          <article className="markdown small" dangerouslySetInnerHTML={{ __html: renderMarkdown(r.explanation) }} />
          {r.functions.length > 0 && (
            <details className="ox2-fns">
              <summary>
                All {r.functions.length} functions: {admin.length} owner or admin, {write.length} anyone, {reads.length} read-only
              </summary>
              {[["Owner or admin", admin], ["Anyone can call", write], ["Read-only", reads]].map(([label, list]) =>
                (list as typeof admin).length ? (
                  <div key={label as string}>
                    <b className="small">{label as string}</b>
                    <ul>
                      {(list as typeof admin).map((f) => (
                        <li key={f.signature}>
                          <code>{f.signature}</code>
                          {f.guard ? <span className="muted small"> · {f.guard}</span> : null}
                          {f.payable ? <span className="muted small"> · takes payment</span> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
            </details>
          )}
          <p className="muted small">A reading of the published source, not a security audit.</p>
        </>
      )}
      {call.err && <p className="studio-err small">{call.err}</p>}
    </section>
  );
}

// ---- Viktor: 30 days of price and volume -------------------------------------------------------------------------
/** Ask GeckoTerminal from this browser (it limits the shared addresses servers ask from); our server if that fails. */
async function chartHere(chain: ChainKey, token: string): Promise<ChartRes> {
  const get = async (u: string) => {
    try {
      const r = await fetch(u, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };
  const got = await chartFromGecko(get, chain, token);
  if (!("error" in got)) return got;
  if (got.code === "invalid") throw new ApiFailure("invalid", got.error);
  return api.tokenChart(chain, token);
}

function drawChart(cv: HTMLCanvasElement, r: ChartRes) {
  const W = 760, H = 320, L = 64, R = 16, T = 40, B = 34;
  cv.width = W * 2;
  cv.height = H * 2;
  const ctx = cv.getContext("2d")!;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  const cs = r.candles;
  const hi = Math.max(...cs.map((c) => c[2])), lo = Math.min(...cs.map((c) => c[3]));
  const vmax = Math.max(...cs.map((c) => c[5]), 1);
  const x = (i: number) => L + ((W - L - R) * (i + 0.5)) / cs.length;
  const y = (p: number) => T + (H - T - B) * 0.72 * (1 - (p - lo) / (hi - lo || 1));
  // a young token has only a few days: keep the candles candle-sized
  const bw = Math.min(16, Math.max(3, ((W - L - R) / cs.length) * 0.6));
  // volume bars along the bottom
  cs.forEach((c, i) => {
    const h = ((H - T - B) * 0.24 * c[5]) / vmax;
    ctx.fillStyle = "#E0E7FF";
    ctx.fillRect(x(i) - bw / 2, H - B - h, bw, h);
  });
  // candles
  cs.forEach((c, i) => {
    const up = c[4] >= c[1];
    ctx.strokeStyle = ctx.fillStyle = up ? "#16A34A" : "#DC2626";
    ctx.beginPath();
    ctx.moveTo(x(i), y(c[2]));
    ctx.lineTo(x(i), y(c[3]));
    ctx.stroke();
    const top = y(Math.max(c[1], c[4])), bot = y(Math.min(c[1], c[4]));
    ctx.fillRect(x(i) - bw / 2, top, bw, Math.max(1, bot - top));
  });
  // tiny prices the short way: $0.0000056 reads as $0.0₅56 (five zeros), so the label fits the margin
  const SUB = "₀₁₂₃₄₅₆₇₈₉";
  const fmt = (p: number) => {
    if (p >= 1) return `$${p.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    const zeros = p > 0 ? Math.floor(-Math.log10(p)) : 0;
    if (zeros < 4) return `$${p.toPrecision(3)}`;
    const digits = Math.round(p * 10 ** (zeros + 2)).toString().replace(/0+$/, "") || "0";
    return `$0.0${[...String(zeros)].map((d) => SUB[+d]).join("")}${digits}`;
  };
  ctx.fillStyle = "#64748B";
  ctx.font = "600 11px Inter, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(fmt(hi), L - 8, y(hi) + 4);
  ctx.fillText(fmt(lo), L - 8, y(lo) + 4);
  ctx.textAlign = "left";
  ctx.fillText(new Date(cs[0][0] * 1000).toISOString().slice(5, 10), L, H - 12);
  ctx.textAlign = "right";
  ctx.fillText(new Date(cs[cs.length - 1][0] * 1000).toISOString().slice(5, 10), W - R, H - 12);
  ctx.textAlign = "left";
  ctx.fillStyle = "#13203F";
  ctx.font = "700 14px 'Space Grotesk', Inter, sans-serif";
  ctx.fillText(`${r.pool.name} · ${r.chain} · daily, last ${cs.length} days`, L, 22);
}

function ChartCard({ token, chain }: { token: string; chain: ChainKey }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const call = useCall<ChartRes>();
  useEffect(() => {
    if (call.res && ref.current) drawChart(ref.current, call.res);
  }, [call.res]);
  return (
    <section className="studio-card ox2-card">
      <header>
        <b>30 days of price and volume</b>
        <span className="muted small">Viktor draws the daily candles of the token's biggest pool, from GeckoTerminal. History, not a forecast. Free.</span>
      </header>
      {!call.res && (
        <div className="result-actions">
          <button type="button" className="btn small" disabled={call.busy} onClick={() => void call.run(() => chartHere(chain, token))}>
            {call.busy ? "Loading…" : "Show 30 days"}
          </button>
        </div>
      )}
      {call.res && (
        <>
          <canvas ref={ref} className="ox2-chart" style={{ width: "100%", aspectRatio: "760 / 320" }} aria-label="Daily candles and volume" />
          <div className="result-actions">
            <button type="button" className="btn small" onClick={() => ref.current?.toBlob((b) => b && downloadBlob(b, `${short(token)}-30-days.png`))}>
              Download PNG
            </button>
            <a className="btn small ghost" href={call.res.pool.url} target="_blank" rel="noopener">
              The pool on GeckoTerminal
            </a>
          </div>
          <p className="muted small">Read {new Date(call.res.readAt).toLocaleString()}. Green: closed higher than it opened; red: lower. Bars: volume in USD. Never a buy or sell call.</p>
        </>
      )}
      {call.err && <p className="studio-err small">{call.err}</p>}
    </section>
  );
}

// ---- Ines: linked holders and the holder snapshot ----------------------------------------------------------------
function LinkedCard({ token, chain }: { token: string; chain: ChainKey }) {
  const visitorId = useStore((s) => s.visitorId);
  const call = useCall<LinkedRes>();
  const r = call.res;
  const ok = EXPLORER_CHAINS.includes(chain);
  return (
    <section className="studio-card ox2-card">
      <header>
        <b>Linked holders</b>
        <span className="muted small">Ines checks how the top wallets got their tokens: wallets that got their first tokens in the same block, or from the same sender, may belong to one person. Uses one of today's chats.</span>
      </header>
      {!ok ? (
        <p className="muted small">Works on Ethereum and Robinhood Chain for now, where the explorer can be read without a key.</p>
      ) : (
        <div className="result-actions">
          <button type="button" className="btn small" disabled={call.busy} onClick={() => void call.run(() => api.linkedHolders({ visitorId, token, chain }), ["Ines looked for linked wallets among the top holders.", "ines"])}>
            {call.busy ? "Following the tokens…" : "Check the top holders"}
          </button>
        </div>
      )}
      {r && (
        <>
          {r.groups.length ? (
            <ul className="ox2-findings">
              {r.groups.map((g) => (
                <li key={`${g.why}-${g.key}`} className={g.share >= 5 ? "danger" : "warn"}>
                  {g.holders.length} wallets got their first {r.symbol ?? "tokens"} {g.why === "same block" ? `in the same block (#${g.key})` : `from the same sender (${short(g.key)})`}. Together they hold {g.share}% of the supply.
                </li>
              ))}
            </ul>
          ) : (
            <p className="small">No links found among the top wallets: none got their first tokens in the same block or from the same sender.</p>
          )}
          <div className="restock-table">
            <table>
              <thead>
                <tr>
                  <th>Holder</th>
                  <th>Share</th>
                  <th>First tokens from</th>
                </tr>
              </thead>
              <tbody>
                {r.holders.map((h) => (
                  <tr key={h.address}>
                    <td title={h.address}>{h.label ?? short(h.address)}{h.contract ? " (contract)" : ""}</td>
                    <td>{h.share}%</td>
                    <td>{h.firstIn ? (h.firstIn.from.startsWith("contract:") ? `a contract (pool or router), block ${h.firstIn.block}` : `${short(h.firstIn.from)}, block ${h.firstIn.block}`) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">From the {r.chain} explorer's latest transfers for each wallet. A link is a hint, not proof: exchanges and bots also send to many wallets.</p>
        </>
      )}
      {call.err && <p className="studio-err small">{call.err}</p>}
    </section>
  );
}

function SnapshotCard({ token, chain }: { token: string; chain: ChainKey }) {
  const visitorId = useStore((s) => s.visitorId);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const ok = EXPLORER_CHAINS.includes(chain);
  const go = async () => {
    setBusy(true);
    setMsg("");
    try {
      const r = await api.holderSnapshot({ visitorId, token, chain });
      const csv = toCsv([["rank", "address", "balance", "share_percent", "contract", "label"], ...r.holders.map((h, i) => [i + 1, h.address, h.balance, h.share, h.contract ? "yes" : "no", h.label ?? ""])]);
      downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${r.symbol ?? short(token)}-holders-${r.readAt.slice(0, 10)}.csv`);
      setMsg(`${r.holders.length} holders saved${r.partial ? " (the top 500; there are more)" : ""}, read ${new Date(r.readAt).toLocaleString()}.`);
      actions.log("Ines took a snapshot of the holders.", "ines");
    } catch (e) {
      if (e instanceof ApiFailure) actions.setQuota(e.quota);
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="studio-card ox2-card">
      <header>
        <b>Holder snapshot</b>
        <span className="muted small">Ines saves up to 500 holders with their balances and shares as a CSV: for an airdrop list, a record, or to compare later. Uses one of today's chats.</span>
      </header>
      {ok ? (
        <div className="result-actions">
          <button type="button" className="btn small" disabled={busy} onClick={() => void go()}>
            {busy ? "Reading the holders…" : "Download the snapshot (.csv)"}
          </button>
          {msg && <span className="small">{msg}</span>}
        </div>
      ) : (
        <p className="muted small">Works on Ethereum and Robinhood Chain for now, where the explorer can be read without a key.</p>
      )}
    </section>
  );
}

/** The level 2 tools. `token`/`chain`: the first token in the kit, when there is one. */
export function OnchainLevelUp({ token, chain }: { token?: string; chain: string | null }) {
  const key = (CHAIN_KEYS_PLUS as readonly string[]).includes(chain ?? "") ? (chain as ChainKey) : null;
  return (
    <>
      <div className="ox2-head">
        <span>LEVEL 2</span> More from the desk
      </div>
      <SignCheckCard chain={key} />
      <ContractCard first={token ?? ""} chain={key} />
      {token && key && <ChartCard token={token} chain={key} />}
      {token && key && <LinkedCard token={token} chain={key} />}
      {token && key && <SnapshotCard token={token} chain={key} />}
    </>
  );
}
