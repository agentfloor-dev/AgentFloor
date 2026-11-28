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

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown>; disconnect?: () => Promise<void> };
const wallet = (): Eip1193 | null => (window as unknown as { ethereum?: Eip1193 }).ethereum ?? null;

// WalletConnect: a phone wallet scans a QR (or opens by tap on mobile). Loaded only when used.
let wcId: Promise<string | null> | null = null;
const walletConnectId = () =>
  (wcId ??= fetch("/api/config")
    .then((r) => r.json() as Promise<{ walletConnectProjectId?: string | null }>)
    .then((c) => c.walletConnectProjectId ?? null)
    .catch(() => null));
const ROBINHOOD = { id: 4663, rpc: "https://rpc.mainnet.chain.robinhood.com" };
async function walletConnect(): Promise<Eip1193> {
  const projectId = await walletConnectId();
  if (!projectId) throw new Error("WalletConnect isn't set up yet.");
  const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
  const provider = await EthereumProvider.init({
    projectId,
    optionalChains: [ROBINHOOD.id, 1],
    rpcMap: { [ROBINHOOD.id]: ROBINHOOD.rpc },
    showQrModal: true,
    metadata: { name: "AgentFloor", description: "Verify that you hold $AGFL", url: location.origin, icons: [`${location.origin}/favicon.svg`] },
  });
  await provider.connect();
  return provider as unknown as Eip1193;
}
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
  walletConnectReady: async () => !!(await walletConnectId()),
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

  /** `via`: the wallet in this browser, or a phone wallet through WalletConnect */
  async connect(via: "browser" | "walletconnect" = wallet() ? "browser" : "walletconnect") {
    let w: Eip1193 | null = null;
    if (via === "browser") {
      w = wallet();
      if (!w) {
        useHolder.setState({ error: "No wallet found in this browser. Use WalletConnect with a phone wallet, or install a wallet extension." });
        return;
      }
    } else {
      try {
        useHolder.setState({ busy: "connect", error: "" });
        w = await walletConnect();
      } catch (err) {
        const msg = (err as Error).message || "";
        useHolder.setState({ busy: "", error: /reject|closed|cancel/i.test(msg) ? "You closed WalletConnect. Nothing was signed." : msg || "WalletConnect didn't connect. Please try again." });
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
      if (via === "walletconnect") void w.disconnect?.().catch(() => {}); // the session isn't needed after the signature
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
