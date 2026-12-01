// Sign-In with Ethereum (EIP-4361): the message a wallet signs to sign in. It names the site, so the
// wallet can warn when a different site asks for it.
import { keccak_256 } from "@noble/hashes/sha3.js";

/** EIP-55 mixed-case checksum, so wallets recognise the address in a sign-in message. */
export function checksumAddress(address: string): string {
  const lower = address.toLowerCase().replace(/^0x/, "");
  const hash = Array.from(keccak_256(new TextEncoder().encode(lower)), (b) => b.toString(16).padStart(2, "0")).join("");
  return `0x${[...lower].map((ch, i) => (parseInt(hash[i], 16) >= 8 ? ch.toUpperCase() : ch)).join("")}`;
}

/**
 * A Sign-In with Ethereum (EIP-4361) message: it names the site, so a wallet can warn when another site
 * asks you to sign it.
 */
export const SIGNIN_STATEMENT = "Sign in to AgentFloor. This is free: it is not a transaction and it gives no access to your funds.";
export const LINK_STATEMENT = "Link this wallet to your AgentFloor account. This is free: it is not a transaction and it gives no access to your funds.";

export function walletMessage(o: { domain: string; uri: string; address: string; chainId: number; nonce: string; issuedAt: number; expiresAt: number; statement?: string }) {
  return [
    `${o.domain} wants you to sign in with your Ethereum account:`,
    checksumAddress(o.address),
    "",
    o.statement ?? SIGNIN_STATEMENT,
    "",
    `URI: ${o.uri}`,
    "Version: 1",
    `Chain ID: ${o.chainId}`,
    `Nonce: ${o.nonce}`,
    `Issued At: ${new Date(o.issuedAt * 1000).toISOString()}`,
    `Expiration Time: ${new Date(o.expiresAt * 1000).toISOString()}`,
  ].join("\n");
}
