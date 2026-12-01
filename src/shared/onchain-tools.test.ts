import { describe, expect, it } from "vitest";

describe("partner tokens", () => {
  it("needs 0.1% of the supply for $PAPA", async () => {
    const { PARTNERS, partnerMinimum, partnerById } = await import("./holder");
    const papa = partnerById("paparazzi")!;
    expect(PARTNERS).toContain(papa);
    expect(papa.address).toBe("0x8adb88f79c991d572d82144ae6ca8516df2420fc");
    // 1,000,000,000 tokens with 18 decimals → 1,000,000 whole tokens
    expect(partnerMinimum(1_000_000_000n * 10n ** 18n, papa.minBps, 18)).toBe(1_000_000n);
    expect(partnerById("nobody")).toBeNull();
  });
});
