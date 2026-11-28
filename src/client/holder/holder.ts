// Holder perks in the browser: connect a wallet, sign the AgentFloor message, and keep this
// browser's tier (re-checked by the server every few hours).
import { create } from "zustand";
import type { HolderStatus, Poll } from "../../shared/holder";
import { api, ApiFailure } from "../api";
import { actions, useStore } from "../store";

interface HolderState {
  status: HolderStatus | null;
  poll: Poll | null;
  open: boolean;
  busy: "" | "connect" | "sign" | "check" | "vote";
  error: string;
}

export const useHolder = create<HolderState>(() => ({ status: null, poll: null, open: false, busy: "", error: "" }));

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
const wallet = (): Eip1193 | null => (window as unknown as { ethereum?: Eip1193 }).ethereum ?? null;
const toHex = (s: string) => `0x${[...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;

async function refreshQuota() {
  try {
    actions.setQuota(await api.quota(useStore.getState().visitorId));
  } catch {
    // the pill updates on the next request anyway
  }
}

export const holderUi = {
  hasWallet: () => !!wallet(),
  open() {
    useHolder.setState({ open: true, error: "" });
    void holderUi.load();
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

  async connect() {
    const w = wallet();
    if (!w) {
      useHolder.setState({ error: "No wallet found in this browser. Open agentfloor.works in your wallet app's browser, or install a wallet extension." });
      return;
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
