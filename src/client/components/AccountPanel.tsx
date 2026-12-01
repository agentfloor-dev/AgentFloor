import { useEffect, useState } from "react";
import { SCHEDULE_PEOPLE, type Cadence, type Schedule, type ScheduleKind } from "../../shared/account";
import { TEAM_BY_ID, type EmployeeId } from "../../shared/team";
import { accountUi, useAccount } from "../account/account";
import { AgentKeys } from "./AgentKeys";
import { WidgetSetup } from "./WidgetSetup";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Your local day and hour → UTC (the server runs schedules in UTC). */
function toUtc(day: number, hour: number) {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  d.setDate(d.getDate() + ((day - d.getDay() + 7) % 7));
  return { day: d.getUTCDay(), hour: d.getUTCHours() };
}
function toLocal(day: number, hour: number) {
  const d = new Date();
  d.setUTCHours(hour, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + ((day - d.getUTCDay() + 7) % 7));
  return { day: d.getDay(), hour: d.getHours() };
}
const when = (s: Schedule) => {
  const l = toLocal(s.day, s.hour);
  const h = `${String(l.hour).padStart(2, "0")}:00`;
  return s.cadence === "daily" ? `Every day at ${h}` : s.cadence === "weekdays" ? `Weekdays at ${h}` : `Every ${DAYS[l.day]} at ${h}`;
};

const PRESETS: { label: string; kind: ScheduleKind; title: string; who: EmployeeId; prompt: string; cadence: Cadence; day: number; hour: number; web: boolean }[] = [
  { label: "Monday meeting", kind: "meeting", title: "Monday meeting", who: "jason", prompt: "", cadence: "weekly", day: 1, hour: 9, web: false },
  { label: "Weekly report from Lucia", kind: "weekly", title: "Weekly report", who: "lucia", prompt: "", cadence: "weekly", day: 1, hour: 8, web: false },
  { label: "Daily brief from Lucia", kind: "brief", title: "Daily brief", who: "lucia", prompt: "", cadence: "daily", day: 1, hour: 7, web: false },
  { label: "Industry news from Hana", kind: "task", title: "Industry news", who: "hana", prompt: "Summarize the most important news this week for my industry: [your industry]. Five items, why each matters, and one thing I should do about it.", cadence: "weekly", day: 1, hour: 8, web: true },
  { label: "Store check from Owen", kind: "task", title: "Weekly store check", who: "owen", prompt: "A weekly check for my online shop: [what you sell, where you sell it]. Three things to do this week (one for listings, one for prices or promos, one for customer service), each with why and how, and a five-point checklist.", cadence: "weekly", day: 1, hour: 9, web: false },
  { label: "Watchlist from Viktor", kind: "watch", title: "Watchlist", who: "viktor", prompt: "", cadence: "daily", day: 1, hour: 8, web: false },
  { label: "Post ideas from Freya", kind: "task", title: "Post ideas", who: "freya", prompt: "Give me three ready-to-post social media ideas for today, with the copy for each.", cadence: "weekdays", day: 1, hour: 9, web: false },
];

function ScheduleForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState(PRESETS[0]);
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  return (
    <form
      className="publish-box"
      onSubmit={async (e) => {
        e.preventDefault();
        const u = toUtc(f.day, f.hour);
        if (await accountUi.saveSchedule({ kind: f.kind, title: f.title, prompt: f.prompt, who: f.who, cadence: f.cadence, day: u.day, hour: u.hour, web: f.web })) onDone();
      }}
    >
      <div className="launch-chips">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" className={`btn small ${f.label === p.label ? "primary" : "ghost"}`} onClick={() => setF(p)}>
            {p.label}
          </button>
        ))}
      </div>
      <label className="small">
        Name
        <input value={f.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} required />
      </label>
      {f.kind === "task" && (
        <>
          <label className="small">
            Who
            <select value={f.who} onChange={(e) => set({ who: e.target.value as EmployeeId })}>
              {SCHEDULE_PEOPLE.filter((id) => id !== "lucia" && id !== "jason").map((id) => (
                <option key={id} value={id}>{`${TEAM_BY_ID[id].name} (${TEAM_BY_ID[id].role})`}</option>
              ))}
            </select>
          </label>
          <label className="small">
            What to do each time
            <textarea rows={3} value={f.prompt} maxLength={1500} onChange={(e) => set({ prompt: e.target.value })} required minLength={10} />
          </label>
          <label className="check small">
            <input type="checkbox" checked={f.web} onChange={(e) => set({ web: e.target.checked })} /> Search the web first (news, prices, what's new)
          </label>
        </>
      )}
      {f.kind === "watch" && (
        <label className="small">
          Addresses to watch (up to three tokens or wallets, any chain; add "on Base" to say where)
          <textarea rows={2} value={f.prompt} maxLength={600} onChange={(e) => set({ prompt: e.target.value })} required minLength={42} placeholder="0x… 0x…" />
          <span className="muted small">Viktor reads them from the chain each time and writes what changed: owner, supply, holders, liquidity, approvals. Read-only, no AI guesswork.</span>
        </label>
      )}
      {f.kind === "weekly" && <p className="muted small">Lucia sums up what the team did for you this week and suggests what to give them next.</p>}
      {f.kind === "brief" && <p className="muted small">Each morning Lucia writes a short brief: what the team made for you yesterday, what else runs today, and three suggestions.</p>}
      {f.kind === "meeting" && <p className="muted small">Jason holds a short meeting about your week with the people who fit it, and Grace writes the minutes. Watch it in the meeting room the next time you open the office.</p>}
      <div className="sched-when">
        <select value={f.cadence} onChange={(e) => set({ cadence: e.target.value as Cadence })} aria-label="How often">
          <option value="daily">Every day</option>
          <option value="weekdays">Weekdays</option>
          <option value="weekly">Once a week</option>
        </select>
        {f.cadence === "weekly" && (
          <select value={f.day} onChange={(e) => set({ day: Number(e.target.value) })} aria-label="Day">
            {DAYS.map((d, i) => (
              <option key={d} value={i}>{d}</option>
            ))}
          </select>
        )}
        <select value={f.hour} onChange={(e) => set({ hour: Number(e.target.value) })} aria-label="Time">
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>{`${String(h).padStart(2, "0")}:00`}</option>
          ))}
        </select>
      </div>
      <div className="result-actions">
        <button type="submit" className="btn small primary">Save schedule</button>
        <button type="button" className="btn small" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

/** Sign in, sync, and the work the team does on a schedule. */
export function AccountPanel() {
  const { open, account, busy, error, pendingLink, emailSent, emailAvailable, syncedAt, schedules, walletLink, linkingFor, emailAdding } = useAccount();
  const [email, setEmail] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [copied, setCopied] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && accountUi.close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && accountUi.close()}>
      <section className="card modal account-modal" role="dialog" aria-modal="true" aria-label="Your account">
        <header className="modal-head">
          <div>
            <h2>{account ? "Your account" : "Sign in"}</h2>
            <p className="muted small">{account ? "Your results, projects and pages follow you to any device." : "Keep your work on every device, and let the team work on a schedule."}</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={accountUi.close}>×</button>
        </header>
        <div className="modal-body">
          {error && <p className="notice small">{error}</p>}
          {linkingFor ? (
            <div className="account-signin">
              {linkingFor.done ? (
                <>
                  <p>
                    Linked <b>{short(linkingFor.done)}</b> to {linkingFor.email ? <b>{linkingFor.email}</b> : "your account"}.
                  </p>
                  <p className="muted small">Go back to the browser you came from: it picks the wallet up in a few seconds, and the wallet's holder perks follow you to every browser you sign in on.</p>
                  <div className="result-actions">
                    <button type="button" className="btn primary" onClick={accountUi.closeLinking}>Done</button>
                  </div>
                </>
              ) : (
                <>
                  <p>
                    Link this wallet to the AgentFloor account {linkingFor.email ? <b>{linkingFor.email}</b> : "that made this link"}?
                  </p>
                  {linkingFor.hasWallet && <p className="muted small">It replaces the wallet that account has now.</p>}
                  <p className="notice small">Only go ahead if you made this link yourself. The wallet will be able to sign in to that account. One free signature: not a transaction, nothing leaves your wallet.</p>
                  <div className="result-actions">
                    <button type="button" className="btn primary" disabled={busy === "link"} onClick={() => void accountUi.signLinkHere()}>
                      {busy === "link" ? "Waiting for your wallet…" : "Link this wallet"}
                    </button>
                    <button type="button" className="btn" disabled={busy === "link"} onClick={accountUi.closeLinking}>Not me</button>
                  </div>
                </>
              )}
            </div>
          ) : pendingLink ? (
            <div className="account-signin">
              <p>
                Sign in as <b>{pendingLink.email}</b>?
              </p>
              {account && <p className="muted small">You'll be signed out of {account.email ?? (account.address ? short(account.address) : "your account")} on this device.</p>}
              {!pendingLink.sameBrowser && (
                <p className="notice small">
                  This link was asked for on another device or browser. If that wasn't you, press <b>Not me</b>. If you go ahead, the work already in this browser stays here and isn't added to the account; what you make from now on syncs.
                </p>
              )}
              <div className="result-actions">
                <button type="button" className="btn primary" disabled={busy === "verify"} onClick={() => void accountUi.confirmLink()}>
                  {busy === "verify" ? "Signing you in…" : "Sign in"}
                </button>
                <button type="button" className="btn" disabled={busy === "verify"} onClick={accountUi.cancelLink}>Not me</button>
              </div>
            </div>
          ) : !account ? (
            busy === "verify" ? (
              <p>One moment…</p>
            ) : emailSent ? (
              <p>We sent a sign-in link to <b>{emailSent}</b>. Open it on this device or any other. It works once, for 20 minutes.</p>
            ) : (
              <div className="account-signin">
                <button type="button" className="btn primary" disabled={!!busy} onClick={() => void accountUi.wallet()}>
                  {busy === "wallet" ? "Waiting for your wallet…" : "Sign in with a wallet"}
                </button>
                <p className="muted small">One free signature: not a transaction, nothing leaves your wallet. The same wallet signs you in on any device.</p>
                {emailAvailable ? (
                  <form
                    className="account-email"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (email.includes("@")) void accountUi.email(email.trim());
                    }}
                  >
                    <input type="email" value={email} placeholder="you@example.com" onChange={(e) => setEmail(e.target.value)} required aria-label="Email" />
                    <button type="submit" className="btn" disabled={!!busy}>{busy === "email" ? "Sending…" : "Email me a link"}</button>
                  </form>
                ) : (
                  emailAvailable === false && <p className="muted small">Sign-in by email is coming soon.</p>
                )}
                <p className="muted small">Without an account, everything stays in this browser.</p>
              </div>
            )
          ) : (
            <>
              <div className="account-who">
                <div>
                  <b>{account.email ?? (account.address ? short(account.address) : "Account")}</b>
                  <span className="muted small"> · {syncedAt ? `synced ${new Date(syncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "syncing…"}</span>
                </div>
                <div className="result-actions">
                  <button type="button" className="btn small" onClick={accountUi.syncNow}>Sync now</button>
                  <button type="button" className="btn small" onClick={() => void accountUi.signOut()}>Sign out</button>
                </div>
              </div>
              <p className="muted small">Synced: your last results (spreadsheets and attached files stay on the device that made them), projects and published pages.</p>

              <h3 className="account-h">Ways to sign in</h3>
              <div className="account-ways">
                <div className="account-way">
                  <b>Email</b>
                  {account.email ? (
                    <span>{account.email}</span>
                  ) : emailAdding ? (
                    <span className="muted small">We sent a link to <b>{emailAdding}</b>. Open it on any device to add the email.</span>
                  ) : emailAvailable ? (
                    <form
                      className="account-email"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (newEmail.includes("@")) void accountUi.addEmail(newEmail.trim());
                      }}
                    >
                      <input type="email" value={newEmail} placeholder="you@example.com" onChange={(e) => setNewEmail(e.target.value)} required aria-label="Email to add" />
                      <button type="submit" className="btn small" disabled={!!busy}>{busy === "addEmail" ? "Sending…" : "Add email"}</button>
                    </form>
                  ) : (
                    <span className="muted small">None yet.</span>
                  )}
                </div>
                <div className="account-way">
                  <b>Wallet</b>
                  {account.address ? (
                    <span>
                      {short(account.address)}{" "}
                      {account.email && (
                        <button type="button" className="btn small ghost" onClick={() => void accountUi.unlinkWallet()}>Unlink</button>
                      )}
                    </span>
                  ) : walletLink ? (
                    <div className="wallet-link">
                      <p className="small">Open this link in your wallet app's browser (Phantom, MetaMask, Coinbase Wallet…) and sign there. This page picks it up by itself.</p>
                      <div className="account-email">
                        <input readOnly value={walletLink.url} onFocus={(e) => e.currentTarget.select()} aria-label="Link for your wallet app" />
                        <button
                          type="button"
                          className="btn small"
                          onClick={async () => {
                            await navigator.clipboard.writeText(walletLink.url).catch(() => {});
                            setCopied(true);
                            window.setTimeout(() => setCopied(false), 1500);
                          }}
                        >
                          {copied ? "Copied" : "Copy"}
                        </button>
                      </div>
                      <p className="muted small">Waiting for your wallet… The link works once, for 15 minutes. Keep it to yourself: whoever uses it links their wallet to this account.</p>
                      <button type="button" className="btn small ghost" onClick={accountUi.cancelWalletLink}>Cancel</button>
                    </div>
                  ) : (
                    <span className="result-actions">
                      <button type="button" className="btn small" disabled={!!busy} onClick={() => void accountUi.linkWallet()}>{busy === "link" ? "Waiting for your wallet…" : "Link a wallet"}</button>
                      <button type="button" className="btn small ghost" disabled={!!busy} onClick={() => void accountUi.walletLinkCode()}>Use my phone's wallet app</button>
                    </span>
                  )}
                </div>
              </div>
              <p className="muted small">With a wallet linked, its $AGFL holder perks follow you to every browser you sign in on, with no new signature. On a phone, sign in by email in any browser and link the wallet once from its app.</p>

              <h3 className="account-h">On a schedule</h3>
              <p className="muted small">The team does these on time, even when the office is closed. The result is waiting the next time you open it.</p>
              {!schedules.length && !adding && <p className="muted">Nothing scheduled yet.</p>}
              <ul className="my-pages">
                {schedules.map((s) => (
                  <li key={s.id}>
                    <div>
                      <b>{s.title}</b> <span className="muted small">· {TEAM_BY_ID[s.who]?.name} · {when(s)}{s.web ? " · searches the web" : ""}{s.active ? "" : " · paused"}</span>
                      <br />
                      <span className="muted small">
                        Next: {new Date(s.nextRun * 1000).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}
                        {s.lastRun ? ` · last ran ${new Date(s.lastRun * 1000).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
                      </span>
                      {s.lastError && <span className="small sched-err"> · {s.lastError}</span>}
                    </div>
                    <div className="result-actions">
                      <button type="button" className="btn small" onClick={() => void accountUi.runSchedule(s.id)}>Run now</button>
                      <button type="button" className="btn small" onClick={() => void accountUi.saveSchedule({ ...s, active: !s.active })}>{s.active ? "Pause" : "Resume"}</button>
                      <button type="button" className="btn small danger" onClick={() => void accountUi.deleteSchedule(s.id)}>Delete</button>
                    </div>
                  </li>
                ))}
              </ul>
              {adding ? <ScheduleForm onDone={() => setAdding(false)} /> : schedules.length < 5 && <button type="button" className="btn small primary" onClick={() => setAdding(true)}>+ Schedule work</button>}

              <WidgetSetup />

              <AgentKeys />

              <div className="account-danger">
                {confirmDelete ? (
                  <>
                    <span className="small">Delete the account, its synced work and schedules?</span>
                    <button type="button" className="btn small danger" onClick={() => void accountUi.deleteAccount()}>Yes, delete</button>
                    <button type="button" className="btn small" onClick={() => setConfirmDelete(false)}>Keep it</button>
                  </>
                ) : (
                  <button type="button" className="btn small ghost" onClick={() => setConfirmDelete(true)}>Delete account</button>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

/** The header button: "Sign in", or who you are. */
export function AccountButton({ className = "" }: { className?: string }) {
  const account = useAccount((s) => s.account);
  return (
    <button type="button" className={`btn ghost small ${className}`} onClick={accountUi.open}>
      {account ? `● ${account.email ? account.email.split("@")[0] : account.address ? short(account.address) : "Account"}` : "Sign in"}
    </button>
  );
}
