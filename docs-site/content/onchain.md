# Onchain Desk

Six people on floor 2 who read the chain for you, on **Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Chain, Avalanche, Gnosis, Robinhood Chain and Solana**. Paste a token, a wallet or a transaction and they explain what the chain shows, in plain words, with the red flags.

They work in the third of the three rooms along the front of floor 2, next to Creative Studio and the roof terrace.

| | Role | What they write |
|---|---|---|
| **Viktor** (lead) | Chain Analyst | What each item is, the key facts and a verdict as red flags and reassurances |
| **Nadia** | Contract Reviewer | Who owns the contract and every power they keep: minting, pausing, blacklists, taxes, upgrades, mint and freeze authority on Solana |
| **Ines** | Onchain Data Analyst | Holders, how concentrated the supply is, pools and liquidity, what moved in a transaction |
| **Felipe** | Tokenomics Designer | Supply and allocation as a table with formulas, or a token design with vesting if you're building one |
| **Tobias** | Wallet Safety | Open approvals and how to revoke them, scam signs, how to check an official address |
| **Mei** | Web3 Docs Writer | A plain summary, an FAQ, a glossary and a transparency note |

## Get a chain kit

Pick **Chain kit (Onchain Desk)** as the output, or press **Get a chain kit from Onchain Desk** on any of their profiles, then paste what you want checked with your question:

- *"Is this token on Base risky to hold? 0x…"*
- *"What's going on in my wallet? Any approvals I should revoke? 0x…"*
- *"What happened in this transaction? 0x…"*
- *"Design the tokenomics for a game token: 100 million supply, team, players and treasury."*

The chain is read once, by code, when the job starts (up to three addresses or transactions). Jason takes the lift up to brief Viktor, the kit goes round the desk, and Viktor brings it down. You get the whole kit as one result, with:

- **Tables and tokenomics (.xlsx):** every table in the kit as a spreadsheet;
- **Chain data (.json):** exactly what the desk read from the chain, so you can check it yourself;
- PDF and Word, like every result.

One chain kit a day is free. Without an address or a hash, the desk works from your question: a contract checklist, a token design or a safety checklist.

## The desk's tools

Under every chain kit, the desk turns what it read into things you can see, keep and share. Everything stays read-only.

| Tool | Who | What you get | Uses |
|---|---|---|---|
| **Who holds it** | Ines | The top holders as a chart, each labelled as a pool, a burn address, a locker, the creator, a contract or a wallet, with the concentration counted by code: what the top 10 hold, and what the top 10 wallets hold once pools and burns are left out. Download it as a PNG. | Nothing |
| **Burns and supply** | Viktor | What sits in the burn addresses (0x…dEaD and the zero address) as a share of the supply, and the burns day by day for the last 30 days where the chain's public node allows it. | Nothing |
| **The transaction, drawn** | Ines | Any transaction as a picture: who sent what to whom, approvals dashed. Download it as a PNG. | Nothing |
| **Approvals to review** | Tobias | A wallet's open token approvals, riskiest first (flagged spenders, then unlimited ones), with a link to review and revoke them on revoke.cash, and the list as a CSV. You revoke in your own wallet; the desk never asks you to sign anything. | Nothing |
| **Watch it every day** | Viktor | A schedule in your account: each day Viktor reads up to three tokens or wallets from the chain and writes what changed (a new owner, new tokens minted, holders moving, liquidity pulled, new approvals), plus Paparazzi's stories and alerts about each watched token. Also under Account → schedules. | An account |
| **Two tokens side by side** | Nadia, Ines | Paste two token addresses, on any chains: owner powers, upgradeability, taxes, holders, the top-10 share and liquidity in one table. Facts only. | One chat message |
| **Tokenomics you can move** | Felipe | His allocation from the kit (or a starting one): change any share, unlock at launch, cliff or vesting and the unlock chart follows. Download the sheet with formulas (.xlsx) and the unlock dates (.ics). | Nothing |
| **In the news** | Viktor | Verified stories that name the token, from our partner newsroom [Paparazzi](https://paparazzi.fun): each with its trust score, the number of outlets that reported it, and whether it reads as good news, bad news or neutral for the token. Alerts about the contract come first. The desk reads these stories too and mentions them where they matter. News, never a buy or sell call. See [Robinhood Chain news](/news). | Nothing |
| **Fact card and plain words** | Mei | The key facts, red flags and reassurances on one shareable image, never a buy or sell call, and the whole kit rewritten for someone new to crypto. | One team task for the rewrite |

## Level 2: before you sign, and more

Under every chain kit there's a second row of tools, **Level 2**. They're read-only too, and they work on Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Chain, Avalanche, Gnosis and Robinhood Chain unless the table says otherwise.

| Tool | Who | What you get | Uses |
|---|---|---|---|
| **Check before you sign** | Tobias | Paste what your wallet asks you to approve: the signature request (the JSON), a message, or the transaction data (`0x…`, with the contract it goes to). He decodes it by code and says what it would let someone do: spend a token (and whether the amount is unlimited), move all your NFTs, list your NFTs for free, sign a blind hash, or just sign you in. You get a verdict (looks fine, be careful, or don't sign), the decoded fields, and GoPlus's flags on the spender. Nothing is signed or sent. | One chat message |
| **Read the contract** | Nadia | Any contract's verified source, from Sourcify or the explorer, explained in plain words: what the owner or admins can do, what anyone can do, and what to check. She reads whether ownership is renounced and follows proxies to the code behind them. Every function is listed, sorted into owner or admin, anyone, and read-only. A reading of the source, not a security audit. | One chat message |
| **30 days of price and volume** | Viktor | Daily candles and volume for the token's biggest pool, from GeckoTerminal, as a chart you can download as a PNG. History, never a forecast. | Nothing |
| **Linked holders** | Ines | How the top wallets got their first tokens: wallets that got them in the same block, or from the same sender, are grouped as possibly one person. Pools and burn addresses are left out. A hint, not proof. Ethereum and Robinhood Chain. | One chat message |
| **Holder snapshot** | Ines | Up to 500 holders with their balances and shares, as a CSV: for an airdrop list, a record, or to compare later. Ethereum and Robinhood Chain. | One chat message |

If a tool can't finish (an explorer is busy, a contract isn't verified), the chat message comes back to you.

## Wallets, transactions, the chain, stock tokens and the macro calendar (via Octio)

Below Level 2 there are five more cards, with data read through [Octio](https://www.octio.xyz). They're read-only, and every number says where it came from and when it was read.

| Card | Who | What you get | Uses |
|---|---|---|---|
| **The whole portfolio** | Tobias | Every token a wallet holds on Robinhood Chain or Base, found by an indexer, with USD values where there's a reference price (never a guess for the rest). He marks **look-alikes**: tokens named like a real one, such as a fake USDG or a fake ETH, that someone sent to the wallet. Don't sell, swap or follow a link in their name: that's how they drain wallets. Download it as a CSV. | One chat message |
| **Explain a transaction** | Mei | Paste a transaction hash from Robinhood Chain or Base and get one sentence on what it did, whether it went through, the fee, every token that moved (from and to), and any access it gave an app to spend tokens or took back. **Unlimited access** and **look-alike** tokens are marked in red and amber. Copy the explanation or open it in the explorer. Token names come from the chain and anyone can make one up, so a name alone proves nothing. | One chat message |
| **The chain at a glance** | Viktor | Robinhood Chain or Base as a whole: the value locked in its apps (TVL) with its 1, 7 and 30-day change, the largest apps, and the stablecoins on the chain with their supply there and how close they are to $1. DefiLlama's public numbers. | Nothing |
| **Stock tokens on Robinhood Chain** | Ines | The twelve Robinhood stock tokens (NVDA, TSLA, AAPL, GOOGL, MSFT, AMZN, META, AMD, COIN, MSTR, PLTR and MU) over the last hour, 6 hours or 24 hours: how much was minted and redeemed in USD, the net for each with its share of the supply, the price, and whether a token or its price feed is paused. Worked out from the chain's own records. Download it as a CSV. Facts, not advice. | Nothing |
| **US macro calendar** | Lukas | The dates that move markets for the next three weeks: Fed rate decisions and minutes, CPI, PPI and PCE, the jobs report, JOLTS, GDP and Treasury auctions, with times in New York and the actual numbers once they're out. From the agencies' own calendars. Add the coming ones to your calendar as an .ics file. Facts, never a forecast. | Nothing |

The chain, stock-token and calendar cards are shared by everyone and refreshed every 15 minutes to a few hours, so they're free. An explained transaction is kept, since a mined transaction never changes: the same hash a second time costs nothing more. If Octio can't be read, the cards show the last answer with a note, or say so.

## $AGFL's burns, live

The [token page](https://agentfloor.works/token) shows a burn report counted from Robinhood Chain: everything sent to the dead address, as a share of the supply, and day by day since launch. It refreshes every ten minutes.

## Which chain?

You don't have to say. A Solana address or signature is recognised by its format. An `0x` address can exist on many chains, so the desk looks for it on all of them at once: a token is read on the chain where its contract lives; a wallet is shown on the chains where it has a balance or has sent transactions. Mention the chain ("on Base", "on BNB Chain") to look there first.

## AI agents on Robinhood Chain

AI agents on Robinhood Chain can register an identity with the **ERC-8004** registry. Ask about one by its id (*"Who is agent #42?"*) or paste a wallet, and the desk reads:

- **From the registry:** whether the id exists, who owns it, whether a separate agent wallet is set, and its registration file (the agent's own description of itself, so a claim, not a fact). For a wallet: how many agent ids it holds.
- **From Tokyo Futuro's Bureau,** an outside record: the agent's public work on their job board and feedback on the reputation registry. The desk names it as an outside source.

## Chat with them

Each of them also answers in chat, in the office or on the [chat page](/chat). Paste an address or a transaction in your message and they get the live data with it.

## Where the data comes from

- **The chains themselves:** public RPC endpoints for each chain (and Robinhood Chain's own RPC), for balances, contract reads, owners and transactions.
- **GoPlus Security:** automated risk checks: honeypot and tax flags, mint and owner powers, top holders, liquidity locks, open approvals and malicious-address flags.
- **DexScreener:** pools, liquidity and volume.
- **Blockscout:** token balances, holders and transfers, where an explorer answers.
- **Sourcify:** verified contract source, for Read the contract.
- **GeckoTerminal:** daily candles for the 30-day chart, asked by your browser directly.
- **Octio:** wallet portfolios and transactions on Robinhood Chain and Base, the Robinhood stock-token flows, chain TVL and stablecoins (from DefiLlama), and the US macro calendar (from the Fed, BLS, BEA and TreasuryDirect), asked by our server.
- **openchain.xyz:** function names, for transaction data the desk doesn't already know.
- **Alchemy:** token transfers on Robinhood Chain, for linked holders and the snapshot.
- **The ERC-8004 identity registry** on Robinhood Chain, and **Tokyo Futuro's public Bureau** for agent ids (an outside record, labelled as one).

Every kit says which chains it read and when. Automated checks can miss things, and token names and symbols can be copied by anyone: always check an official address on the project's own site.

## What the desk won't do

- **Sign, send or move anything.** Everything is read-only.
- **Ask for a seed phrase, a private key or a wallet signature.** Nobody legitimate will. Never share them.
- **Give financial advice.** No buy, sell or hold calls, no price predictions, and no "safe" or "unsafe" label: you get the facts and the red flags.
- **Audit a contract.** Nadia reviews public data and automated checks; that isn't a security audit.

## The official $AGFL

Paste an address to Viktor or Ingrid and they'll tell you whether it matches the official contract on [agentfloor.works/token](https://agentfloor.works/token).
