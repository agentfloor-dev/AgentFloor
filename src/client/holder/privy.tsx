// Privy's wallet modal, used only to connect an external wallet (MetaMask, Coinbase, Rabby, a phone
// wallet by QR…) and hand back its EIP-1193 provider, so the holder check can ask for one signature.
// Loaded on demand: nothing from Privy runs until the visitor presses "Connect wallet".
import { PrivyProvider, useConnectWallet, usePrivy } from "@privy-io/react-auth";
import { useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";

export interface Eip1193 {
  request: (a: { method: string; params?: unknown[] }) => Promise<unknown>;
}

const robinhood = {
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
  blockExplorers: { default: { name: "Blockscout", url: "https://robinhoodchain.blockscout.com" } },
} as const;

type Pending = { resolve: (v: { provider: Eip1193; address: string }) => void; reject: (e: Error) => void };

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let openModal: (() => void) | null = null;
let pending: Pending | null = null;

function Connector() {
  const { connectWallet } = useConnectWallet({
    onSuccess: async ({ wallet }) => {
      const p = pending;
      pending = null;
      if (!p) return;
      try {
        const w = wallet as unknown as { address: string; getEthereumProvider?: () => Promise<Eip1193> };
        if (!w.getEthereumProvider) throw new Error("That wallet can't sign messages here. Try an Ethereum wallet.");
        p.resolve({ provider: await w.getEthereumProvider(), address: w.address });
      } catch (err) {
        p.reject(err as Error);
      }
    },
    onError: (error) => {
      const p = pending;
      pending = null;
      p?.reject(new Error(String(error)));
    },
  });
  const { ready } = usePrivy();
  const ref = useRef(connectWallet);
  ref.current = connectWallet;
  useEffect(() => {
    if (!ready) return; // the picker renders empty if opened before Privy has loaded its config
    openModal = () => ref.current({ walletChainType: "ethereum-only" } as never);
    return () => {
      openModal = null;
    };
  }, [ready]);
  return null;
}

function mount(appId: string) {
  if (root) return;
  host = document.createElement("div");
  host.id = "privy-host";
  document.body.appendChild(host);
  root = createRoot(host);
  root.render(
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ["wallet"],
        appearance: { theme: "light", accentColor: "#2F5BEA", walletChainType: "ethereum-only", showWalletLoginFirst: true },
        embeddedWallets: { ethereum: { createOnLogin: "off" } },
        supportedChains: [robinhood as never],
        defaultChain: robinhood as never,
      }}
    >
      <Connector />
    </PrivyProvider>,
  );
}

/** Start Privy in the background (when the Holders panel opens), so the picker opens instantly. */
export function preloadPrivy(appId: string) {
  mount(appId);
}

/** True once the picker can open. */
export const isPrivyReady = () => !!openModal;

/** Resolves once the picker can open (or after `ms`). */
export async function privyReady(ms = 15000) {
  for (let i = 0; i < ms / 50 && !openModal; i++) await new Promise((r) => setTimeout(r, 50));
  return !!openModal;
}

/** Open Privy's wallet picker and resolve with the chosen wallet's provider and address. */
export async function connectWithPrivy(appId: string): Promise<{ provider: Eip1193; address: string }> {
  mount(appId);
  // wait for the provider to come up
  for (let i = 0; i < 300 && !openModal; i++) await new Promise((r) => setTimeout(r, 50));
  if (!openModal) throw new Error("The wallet picker didn't load. Please try again.");
  pending?.reject(new Error("cancelled"));
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    openModal!();
  });
}
