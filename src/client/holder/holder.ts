// Holder perks in the browser: connect a wallet, sign the AgentFloor message, and keep this
// browser's tier (re-checked by the server every few hours).
import { create } from "zustand";
import type { HolderStatus, Poll } from "../../shared/holder";
import { api, ApiFailure, setHolderPass } from "../api";
import { actions, useStore } from "../store";

interface HolderState {
  status: HolderStatus | null;
  poll: Poll | null;
  open: boolean;
  busy: "" | "connect" | "sign" | "check" | "vote";
  error: string;
}

export const useHolder = create<HolderState>(() => ({ status: null, poll: null, open: false, busy: "", error: "" }));
// every API call carries this browser's signed holder pass (holders keep the main models in light mode)
useHolder.subscribe((st, prev) => {
  if (st.status?.pass !== prev.status?.pass) setHolderPass(st.status?.pass ?? null);
});

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown>; disconnect?: () => Promise<void> };
const wallet = (): Eip1193 | null => (window as unknown as { ethereum?: Eip1193 }).ethereum ?? null;

// Privy's wallet picker (MetaMask, Coinbase, Rabby, a phone wallet by QR…), loaded only when used.
let privyId: Promise<string | null> | null = null;
const privyAppId = () =>
  (privyId ??= fetch("/api/config")
    .then((r) => r.json() as Promise<{ privyAppId?: string | null }>)
    .then((c) => c.privyAppId ?? null)
    .catch(() => null));
async function privyWallet(): Promise<Eip1193> {
  const appId = await privyAppId();
  if (!appId) throw new Error("The wallet picker isn't set up yet.");
  const { connectWithPrivy } = await import("./privy");
  return (await connectWithPrivy(appId)).provider;
}
const toHex = (s: string) => `0x${[...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;

/** Connect a wallet (the picker, or this browser's) and sign a message. Used by account sign-in. */
export async function signWithWallet(message: (who: { address: string; chainId: number }) => Promise<string>): Promise<{ message: string; signature: string; address: string }> {
  let w: Eip1193 | null = null;
  if (await privyAppId()) w = await privyWallet();
  else w = wallet();
  if (!w) throw new Error("No wallet found in this browser. Install a wallet extension or open agentfloor.works in your wallet app.");
  const accounts = (await w.request({ method: "eth_requestAccounts" })) as string[];
  const address = accounts?.[0];
  if (!address) throw new Error("No account was shared.");
  const chainId = parseInt(String(await w.request({ method: "eth_chainId" }).catch(() => "0x1")), 16) || 1;
  const msg = await message({ address, chainId });
  const signature = (await w.request({ method: "personal_sign", params: [toHex(msg), address] })) as string;
  return { message: msg, signature, address };
}

async function refreshQuota() {
  try {
    actions.setQuota(await api.quota(useStore.getState().visitorId));
  } catch {
    // the pill updates on the next request anyway
  }
}

export const holderUi = {
  hasWallet: () => !!wallet(),
  pickerReady: async () => !!(await privyAppId()),
  open() {
    useHolder.setState({ open: true, error: "" });
    void holderUi.load();
    // warm up the wallet picker while the visitor reads the panel
    void privyAppId().then((id) => {
      if (id) void import("./privy").then((m) => m.preloadPrivy(id));
    });
  },
  close: () => useHolder.setState({ open: false }),

  async load() {
    const v = useStore.getState().visitorId;
    try {
      const [status, poll] = await Promise.all([api.holderStatus(v), api.holderPoll(v)]);
      const before = useHolder.getState().status?.tier ?? 0;
      useHolder.setState({ status, poll: poll.poll });
      if (status.tier !== before) void refreshQuota();
    } catch {
      // offline: keep what we have
    }
  },

  /** `via`: Privy's wallet picker (any wallet, phones by QR), or the wallet in this browser directly */
  async connect(via: "picker" | "browser" = "picker") {
    if (via === "picker" && !(await privyAppId())) via = "browser"; // no picker configured: use this browser's wallet
    let w: Eip1193 | null = null;
    if (via === "browser") {
      w = wallet();
      if (!w) {
        useHolder.setState({ error: "No wallet found in this browser. Install a wallet extension or open agentfloor.works in your wallet app." });
        return;
      }
    } else {
      try {
        useHolder.setState({ busy: "connect", error: "" });
        w = await privyWallet();
      } catch (err) {
        const msg = (err as Error).message || "";
        useHolder.setState({ busy: "", error: /reject|closed|cancel|exited/i.test(msg) ? "You closed the wallet picker. Nothing was signed." : msg || "The wallet didn't connect. Please try again." });
        return;
      }
    }
    const v = useStore.getState().visitorId;
    try {
      useHolder.setState({ busy: "connect", error: "" });
      const accounts = (await w.request({ method: "eth_requestAccounts" })) as string[];
      const account = accounts?.[0];
      if (!account) throw new Error("No account was shared.");
      const { message } = await api.holderNonce(v);
      useHolder.setState({ busy: "sign" });
      const signature = (await w.request({ method: "personal_sign", params: [toHex(message), account] })) as string;
      useHolder.setState({ busy: "check" });
      const status = await api.holderVerify({ visitorId: v, message, signature });
      useHolder.setState({ status, busy: "", error: "" });
      void refreshQuota();
      void holderUi.load();
      if (status.address && status.address.toLowerCase() !== account.toLowerCase()) useHolder.setState({ error: "The wallet signed with a different account than the one selected." });
      actions.toast(status.tier > 0 ? `Verified: ${status.tier === 2 ? "Supporter" : "Holder"} perks are on.` : "Wallet linked. Perks open once the balance has been held long enough.");
    } catch (err) {
      const e = err as { code?: number; message?: string };
      const msg = e.code === 4001 ? "You cancelled in your wallet. Nothing was signed." : err instanceof ApiFailure ? err.message : e.message || "That didn't work. Please try again.";
      useHolder.setState({ busy: "", error: msg });
    }
  },

  async unlink() {
    try {
      const status = await api.holderUnlink(useStore.getState().visitorId);
      useHolder.setState({ status });
      void refreshQuota();
    } catch (err) {
      useHolder.setState({ error: err instanceof ApiFailure ? err.message : "That didn't work. Please try again." });
    }
  },

  async vote(pollId: number, option: number) {
    try {
      useHolder.setState({ busy: "vote", error: "" });
      const r = await api.holderVote({ visitorId: useStore.getState().visitorId, pollId, option });
      useHolder.setState({ poll: r.poll, busy: "" });
    } catch (err) {
      useHolder.setState({ busy: "", error: err instanceof ApiFailure ? err.message : "Your vote didn't go through. Please try again." });
    }
  },
};

/** Load the tier at start, then keep it fresh (the server re-checks the chain when it's due). */
export function startHolder() {
  void holderUi.load();
  const id = window.setInterval(() => !document.hidden && void holderUi.load(), 30 * 60 * 1000);
  return () => clearInterval(id);
}
