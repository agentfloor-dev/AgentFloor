import { describe, expect, it } from "vitest";
import { chainIdOf, chainView, concentration, rankApprovals, recoverItems, revokeUrl, shortAddr, type ViewApproval, type ViewHolder } from "./chainview";

const block = (data: unknown, cut?: number) => {
  const json = JSON.stringify(data, null, 1);
  return `<chain_data read_at="2026-12-01T13:00:00.000Z" chains_read="Ethereum, Base" sources="public RPCs" note="automated checks">\n${cut ? json.slice(0, cut) : json}\n</chain_data>`;
};

const A = (n: string) => `0x${n.padStart(40, "0")}`;
const TOKEN = "0x1111111111111111111111111111111111111111";
const CREATOR = "0x2222222222222222222222222222222222222222";
const PAIR = "0x3333333333333333333333333333333333333333";

const evmToken = {
  kind: "token",
  chain: "Base",
  address: TOKEN,
  name: "Sample Coin",
  symbol: "SMPL",
  decimals: 18,
  totalSupply: "1,000,000,000",
  owner: "0x0000000000000000000000000000000000000000",
  ownershipRenounced: true,
  upgradeableProxy: false,
  powersInBytecode: ["has a burn function"],
  sourceVerified: true,
  riskFlags: ["more tokens can be minted"],
  taxes: { buyPercent: 1, sellPercent: 5, transferPercent: 0 },
  holders: 4321,
  topHolders: [
    { address: "0x000000000000000000000000000000000000dEaD", sharePercent: 20, contract: false, locked: false },
    { address: PAIR, sharePercent: 15, contract: true, locked: false, label: "UniswapV2Pair" },
    { address: A("4"), sharePercent: 10, contract: true, locked: true, label: "UNCX" },
    { address: CREATOR, sharePercent: 8, contract: false, locked: false },
    { address: A("5"), sharePercent: 6, contract: true, locked: false },
    { address: A("6"), sharePercent: 4.5, contract: false, locked: false },
    { address: A("7"), sharePercent: 3, contract: false, locked: false, label: "Some Exchange" },
    { address: A("8"), sharePercent: 2 },
    { address: A("9"), sharePercent: 1 },
    { address: A("a"), sharePercent: 0.5 },
  ],
  creator: { address: CREATOR, sharePercent: 8 },
  liquidityPoolHolders: [{ address: A("b"), sharePercent: 99, locked: true }],
  onTrustList: false,
  pools: { pools: 2, totalLiquidityUsd: 250000, biggestPool: { dex: "uniswap", liquidityUsd: 200000 } },
  explorer: `https://basescan.org/token/${TOKEN}`,
};

const WALLET = "0xabcabcabcabcabcabcabcabcabcabcabcabcabca";
const evmWallet = {
  kind: "wallet",
  chain: "Arbitrum One",
  address: WALLET,
  nativeBalance: "0.42 ETH",
  transactionsSent: 12,
  maliciousFlags: [],
  openApprovals: [
    { token: "USDC", tokenAddress: A("c1"), spender: A("d1"), amount: "1,000", spenderLabel: "Uniswap: Router" },
    { token: "WETH", tokenAddress: A("c2"), spender: A("d2"), amount: "unlimited", spenderLabel: "1inch" },
    { token: "DAI", tokenAddress: A("c3"), spender: A("d3"), amount: "unlimited" },
    { token: "PEPE", tokenAddress: A("c4"), spender: A("d4"), amount: "5", spenderRisk: ["phishing_activities"] },
    { token: "USDT", tokenAddress: A("c5"), spender: A("d5"), amount: "250000", spenderLabel: "Aave" },
  ],
  explorer: `https://arbiscan.io/address/${WALLET}`,
};

const evmTx = {
  kind: "tx",
  chain: "Ethereum",
  hash: `0x${"ab".repeat(32)}`,
  found: true,
  status: "success",
  from: WALLET,
  to: PAIR,
  value: "0 ETH",
  fee: "0.0012 ETH",
  method: "0x38ed1739",
  events: [
    { type: "approval", token: A("c1"), symbol: "USDC", owner: WALLET, spender: PAIR, amount: "unlimited" },
    { type: "transfer", token: A("c1"), symbol: "USDC", from: WALLET, to: PAIR, amount: "100" },
    { type: "transfer", token: A("c2"), symbol: "WETH", from: PAIR, to: WALLET, amount: "0.03" },
  ],
  explorer: `https://etherscan.io/tx/0x${"ab".repeat(32)}`,
};

const rhAddress = {
  kind: "address",
  address: TOKEN,
  isContract: true,
  ethBalance: "0",
  sentTxCount: 1,
  chain: "Robinhood Chain",
  token: {
    address: TOKEN,
    name: "AgentFloor",
    symbol: "AGFL",
    decimals: 18,
    totalSupply: "1,000,000,000",
    isOfficialAgfl: true,
    owner: null,
    ownershipRenounced: null,
    upgradeableProxy: true,
    powers: ["can mint new tokens (mint)"],
    holders: 120,
    topHolders: [
      { address: PAIR, share: 40, label: "UniswapV3Pool" },
      { address: A("e1"), share: 12, label: "contract" },
      { address: A("e2"), share: 5 },
    ],
    market: { priceUsd: "0.001", liquidityUsd: 12345.6, volume24hUsd: 100, fdvUsd: 1000000, pools: 1, dex: "uniswap", url: null, createdAt: "2026-11-30" },
  },
};

describe("chainView: EVM token", () => {
  const v = chainView(block([evmToken]));

  it("reads the token facts", () => {
    expect(v.readAt).toBe("2026-12-01T13:00:00.000Z");
    expect(v.tokens).toHaveLength(1);
    expect(v.wallets).toEqual([]);
    expect(v.txs).toEqual([]);
    const t = v.tokens[0];
    expect(t).toMatchObject({ chain: "Base", address: TOKEN, name: "Sample Coin", symbol: "SMPL", totalSupply: "1,000,000,000", ownershipRenounced: true, upgradeable: false, buyTax: 1, sellTax: 5, holderCount: 4321, liquidityUsd: 250000, sourceVerified: true });
    expect(t.powers).toEqual(["has a burn function"]);
    expect(t.riskFlags).toEqual(["more tokens can be minted"]);
    expect(t.explorer).toContain("basescan.org");
  });

  it("labels each holder", () => {
    const kinds = v.tokens[0].holders.map((h) => h.kind);
    expect(kinds).toEqual(["burn", "pool", "locked", "creator", "contract", "wallet", "wallet", "wallet", "wallet", "wallet"]);
    expect(v.tokens[0].holders[1].label).toBe("UniswapV2Pair");
    expect(v.tokens[0].holders[7].label).toBeUndefined();
  });

  it("counts concentration", () => {
    const c = concentration(v.tokens[0].holders);
    expect(c.top10).toBe(70);
    expect(c.burned).toBe(20);
    expect(c.pooled).toBe(15);
    // plain wallets only: the pool, burn, locked and contract holders are left out
    expect(c.top10Wallets).toBe(19);
  });

  it("treats liquidity-pool holders and pool words as pools", () => {
    const h = chainView(block([{ ...evmToken, topHolders: [{ address: A("b"), sharePercent: 3 }, { address: A("f"), sharePercent: 2, label: "PancakeSwap LP" }] }])).tokens[0].holders;
    expect(h.map((x) => x.kind)).toEqual(["pool", "pool"]);
  });

  it("handles a token with no GoPlus data", () => {
    const t = chainView(block([{ kind: "token", chain: "Gnosis", address: TOKEN, name: null, symbol: "X", totalSupply: "5", owner: null, ownershipRenounced: null, upgradeableProxy: false, powersInBytecode: [], sourceVerified: null, riskFlags: null, taxes: null, holders: null, topHolders: null, creator: null, liquidityPoolHolders: null, pools: null }])).tokens[0];
    expect(t).toMatchObject({ riskFlags: [], holders: [], buyTax: null, sellTax: null, holderCount: null, liquidityUsd: null, sourceVerified: null, explorer: null });
  });
});

describe("chainView: wallet and approvals", () => {
  const w = chainView(block([evmWallet])).wallets[0];

  it("reads the wallet", () => {
    expect(w).toMatchObject({ chain: "Arbitrum One", chainId: 42161, address: WALLET, native: "0.42 ETH", flags: [] });
    expect(w.approvals).toHaveLength(5);
  });

  it("ranks approvals riskiest first", () => {
    expect(w.approvals.map((a) => a.token)).toEqual(["PEPE", "DAI", "WETH", "USDT", "USDC"]);
    expect(w.approvals[0]).toMatchObject({ risky: ["phishing_activities"], unlimited: false, score: 110 });
    expect(w.approvals[1]).toMatchObject({ unlimited: true, score: 60 });
    expect(w.approvals[2]).toMatchObject({ unlimited: true, label: "1inch", score: 50 });
  });

  it("ranking is stable and does not change the input", () => {
    const list: ViewApproval[] = [
      { token: "B", tokenAddress: "", spender: "s1", amount: "10", unlimited: false, risky: [], label: "L", score: 0 },
      { token: "A", tokenAddress: "", spender: "s2", amount: "10", unlimited: false, risky: [], label: "L", score: 0 },
      { token: "C", tokenAddress: "", spender: "s3", amount: "1,500", unlimited: false, risky: [], label: "L", score: 0 },
    ];
    const copy = [...list];
    expect(rankApprovals(list).map((a) => a.token)).toEqual(["C", "A", "B"]);
    expect(list).toEqual(copy);
  });

  it("links to revoke.cash", () => {
    expect(revokeUrl(w.chainId, w.address)).toBe(`https://revoke.cash/address/${WALLET}?chainId=42161`);
    expect(revokeUrl(null, WALLET)).toBe(`https://revoke.cash/address/${WALLET}`);
  });

  it("unwraps a multi-chain wallet", () => {
    const v = chainView(block([{ kind: "multi-chain wallet", address: WALLET, onChains: ["Arbitrum One", "Robinhood Chain"], details: [evmWallet, { kind: "address", address: WALLET, isContract: false, ethBalance: "1.5", sentTxCount: 3, chain: "Robinhood Chain" }] }]));
    expect(v.wallets.map((x) => [x.chain, x.chainId, x.native])).toEqual([
      ["Arbitrum One", 42161, "0.42 ETH"],
      ["Robinhood Chain", 4663, "1.5 ETH"],
    ]);
    expect(v.wallets[1].approvals).toEqual([]);
    expect(v.wallets[1].explorer).toBe(`https://robinhoodchain.blockscout.com/address/${WALLET}`);
  });
});

describe("chainView: transactions", () => {
  it("reads an EVM transaction with transfers and approvals", () => {
    const t = chainView(block([evmTx])).txs[0];
    expect(t).toMatchObject({ chain: "Ethereum", status: "success", from: WALLET, to: PAIR, value: "0 ETH", fee: "0.0012 ETH" });
    expect(t.transfers).toEqual([
      { token: A("c1"), symbol: "USDC", from: WALLET, to: PAIR, amount: "unlimited", kind: "approval" },
      { token: A("c1"), symbol: "USDC", from: WALLET, to: PAIR, amount: "100", kind: "transfer" },
      { token: A("c2"), symbol: "WETH", from: PAIR, to: WALLET, amount: "0.03", kind: "transfer" },
    ]);
  });

  it("reads a Robinhood transaction report", () => {
    const hash = `0x${"cd".repeat(32)}`;
    const t = chainView(block([{ kind: "tx", hash, found: true, status: "failed", from: WALLET, to: TOKEN, valueEth: "0.1", feeEth: "0.0001", transfers: [{ token: TOKEN, symbol: "AGFL", from: WALLET, to: PAIR, amount: "1,000" }], chain: "Robinhood Chain" }])).txs[0];
    expect(t).toMatchObject({ chain: "Robinhood Chain", value: "0.1 ETH", fee: "0.0001 ETH", status: "failed", explorer: `https://robinhoodchain.blockscout.com/tx/${hash}` });
    expect(t.transfers[0]).toMatchObject({ symbol: "AGFL", amount: "1,000", kind: "transfer" });
  });

  it("pairs Solana balance changes into transfers and skips transactions not found", () => {
    const v = chainView(block([
      { kind: "tx", chain: "Solana", signature: "sig1", found: true, status: "success", fee: "0.000005 SOL", signers: ["Alice1"], tokenChanges: [{ owner: "Alice1", mint: "MintA", change: -10 }, { owner: "Bob2", mint: "MintA", change: 10 }], explorer: "https://solscan.io/tx/sig1" },
      { kind: "tx", hash: `0x${"ef".repeat(32)}`, found: false, note: "Not found on any chain the desk reads." },
    ]));
    expect(v.txs).toHaveLength(1);
    expect(v.txs[0]).toMatchObject({ chain: "Solana", hash: "sig1", from: "Alice1" });
    expect(v.txs[0].transfers).toEqual([{ token: "MintA", symbol: null, from: "Alice1", to: "Bob2", amount: "10", kind: "transfer" }]);
  });
});

describe("chainView: Robinhood address report", () => {
  it("turns a nested token into a token view", () => {
    const v = chainView(block([rhAddress]));
    expect(v.wallets).toEqual([]);
    const t = v.tokens[0];
    expect(t).toMatchObject({ chain: "Robinhood Chain", symbol: "AGFL", upgradeable: true, owner: null, ownershipRenounced: null, holderCount: 120, liquidityUsd: 12345.6, buyTax: null, sourceVerified: null });
    expect(t.powers).toEqual(["can mint new tokens (mint)"]);
    expect(t.holders.map((h) => [h.kind, h.share])).toEqual([
      ["pool", 40],
      ["contract", 12],
      ["wallet", 5],
    ]);
    expect(t.explorer).toBe(`https://robinhoodchain.blockscout.com/token/${TOKEN}`);
  });

  it("defaults to Robinhood Chain when the report has no chain name", () => {
    const { chain: _c, ...noChain } = rhAddress;
    expect(chainView(block([noChain])).tokens[0].chain).toBe("Robinhood Chain");
  });

  it("skips a contract that isn't a token", () => {
    expect(chainView(block([{ kind: "address", address: PAIR, isContract: true, ethBalance: "0", sentTxCount: 0 }]))).toMatchObject({ tokens: [], wallets: [], txs: [] });
  });
});

describe("chainView: odd input", () => {
  it("recovers the complete items from a cut-off block", () => {
    const full = JSON.stringify([evmToken, evmWallet, evmTx], null, 1);
    // cut inside the wallet's approvals: only the token is complete
    const cut = full.indexOf('"spender"', full.indexOf("openApprovals")) + 5;
    const v = chainView(block([evmToken, evmWallet, evmTx], cut));
    expect(v.readAt).toBe("2026-12-01T13:00:00.000Z");
    expect(v.tokens.map((t) => t.symbol)).toEqual(["SMPL"]);
    expect(v.tokens[0].holders).toHaveLength(10);
    expect(v.wallets).toEqual([]);
    expect(v.txs).toEqual([]);
  });

  it("keeps a cut that lands inside a string with braces in it", () => {
    const tricky = { ...evmToken, name: 'Odd "} ] {" name' };
    const full = JSON.stringify([tricky, evmWallet], null, 1);
    expect(recoverItems(full.slice(0, full.length - 30)).length).toBe(1);
    expect(chainView(block([tricky, evmWallet], full.length - 30)).tokens[0].name).toBe('Odd "} ] {" name');
  });

  it("returns an empty view for garbage", () => {
    const empty = { readAt: null, tokens: [], wallets: [], txs: [] };
    expect(chainView("")).toEqual(empty);
    expect(chainView("not json at all")).toEqual(empty);
    expect(chainView("[{{{{")).toEqual(empty);
    expect(chainView('<chain_data read_at="x">\n[\n {"kind": "token", "chain"')).toEqual({ ...empty, readAt: "x" });
    expect(chainView('<chain_data>\n[1, "a", null, {"kind": "error", "error": "down"}]\n</chain_data>')).toEqual(empty);
    expect(chainView(undefined as unknown as string)).toEqual(empty);
    expect(chainView(block([{ kind: "token" }, { kind: "wallet", openApprovals: "x" }, { kind: "tx", events: 5 }]))).toMatchObject({ tokens: [], wallets: [], txs: [] });
  });
});

describe("helpers", () => {
  it("shortens addresses", () => {
    expect(shortAddr("0x1234567890abcdef1234567890abcdef1234abcd")).toBe("0x1234…abcd");
    expect(shortAddr("0x12")).toBe("0x12");
    expect(shortAddr("So11111111111111111111111111111111111111112")).toBe("So11…1112");
  });

  it("maps chain names to ids", () => {
    expect(chainIdOf("Ethereum")).toBe(1);
    expect(chainIdOf("BNB Chain")).toBe(56);
    expect(chainIdOf("Robinhood Chain")).toBe(4663);
    expect(chainIdOf("Solana")).toBeNull();
    expect(chainIdOf(null)).toBeNull();
  });

  it("concentration of nothing is zero", () => {
    expect(concentration([])).toEqual({ top10: 0, top10Wallets: 0, burned: 0, pooled: 0 });
    const many: ViewHolder[] = Array.from({ length: 15 }, (_, i) => ({ address: A(String(i + 1)), share: 2, kind: "wallet" }));
    expect(concentration(many).top10).toBe(20);
  });
});
