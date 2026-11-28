-- Holder balances for the official $AGFL token, rebuilt from on-chain transfers (Blockscout's holder API
-- refuses Cloudflare's IPs). Each refresh replays only the blocks after to_block.
CREATE TABLE IF NOT EXISTS chain_holders (
  token TEXT PRIMARY KEY,
  to_block INTEGER NOT NULL,
  balances TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
