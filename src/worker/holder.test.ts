import { describe, expect, it } from "vitest";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { recoverAddress } from "./holder";

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

/** sign like a wallet's personal_sign: EIP-191 prefix, signature r || s || v (27/28) */
function personalSign(priv: Uint8Array, message: string, vBase = 27) {
  const msg = new TextEncoder().encode(message);
  const prefix = new TextEncoder().encode(`\x19Ethereum Signed Message:\n${msg.length}`);
  const hash = keccak_256(new Uint8Array([...prefix, ...msg]));
  const rec = secp256k1.sign(hash, priv, { prehash: false, format: "recovered" }); // [recovery, r, s]
  return `0x${hex(rec.slice(1))}${(rec[0] + vBase).toString(16).padStart(2, "0")}`;
}

describe("recoverAddress", () => {
  const priv = secp256k1.utils.randomSecretKey();
  const address = `0x${hex(keccak_256(secp256k1.getPublicKey(priv, false).slice(1)).slice(-20))}`;
  const message = "AgentFloor: verify that this wallet holds $AGFL.\n\nNonce: abc";

  it("recovers the signer of a personal message (v = 27/28)", () => {
    expect(recoverAddress(message, personalSign(priv, message))).toBe(address);
  });
  it("accepts v = 0/1 too", () => {
    expect(recoverAddress(message, personalSign(priv, message, 0))).toBe(address);
  });
  it("gives another address for another message", () => {
    expect(recoverAddress(`${message}!`, personalSign(priv, message))).not.toBe(address);
  });
  it("rejects garbage", () => {
    expect(recoverAddress(message, `0x${"00".repeat(65)}`)).toBeNull();
  });
});

import { managerSystemPrompt, managerTools } from "./prompts";
import { decideFromToolCalls } from "./manager";

describe("Theo, the holder-only strategist", () => {
  const enumOf = (holder: boolean) => ((managerTools(holder)[0].function.parameters.properties as Record<string, { enum?: readonly string[] }>).employee_id.enum ?? []);
  it("is on Jason's team only for verified holders", () => {
    expect(enumOf(false)).not.toContain("theo");
    expect(enumOf(true)).toContain("theo");
    expect(managerSystemPrompt(false)).not.toContain("Theo");
    expect(managerSystemPrompt(true)).toContain("Theo");
  });
  it("delegations to Theo count only with holder status", () => {
    const call = [{ name: "delegate", args: { employee_id: "theo", instruction: "Write a decision memo", expected_output: "memo" } }];
    expect(decideFromToolCalls(call, "", true).type).toBe("empty");
    expect(decideFromToolCalls(call, "", true, ["theo"]).type).toBe("delegate");
  });
});
