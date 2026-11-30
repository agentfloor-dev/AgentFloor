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
- **Blockscout:** token balances, where an explorer answers.
- **The ERC-8004 identity registry** on Robinhood Chain, and **Tokyo Futuro's public Bureau** for agent ids (an outside record, labelled as one).

Every kit says which chains it read and when. Automated checks can miss things, and token names and symbols can be copied by anyone: always check an official address on the project's own site.

## What the desk won't do

- **Sign, send or move anything.** Everything is read-only.
- **Ask for a seed phrase, a private key or a wallet signature.** Nobody legitimate will. Never share them.
- **Give financial advice.** No buy, sell or hold calls, no price predictions, and no "safe" or "unsafe" label: you get the facts and the red flags.
- **Audit a contract.** Nadia reviews public data and automated checks; that isn't a security audit.

## The official $AGFL

Paste an address to Viktor or Ingrid and they'll tell you whether it matches the official contract on [agentfloor.works/token](https://agentfloor.works/token).
