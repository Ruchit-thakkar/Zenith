import { describe, expect, it } from "vitest";
import {
  hashSecret,
  isValidPattern,
  isValidPin,
  serializePattern,
  verifySecret,
} from "@/lib/crypto";

describe("crypto & lock validation", () => {
  it("hashes and verifies 4-digit PINs with PBKDF2", async () => {
    expect(isValidPin("1234")).toBe(true);
    expect(isValidPin("123")).toBe(false);
    expect(isValidPin("12ab")).toBe(false);

    const { salt, hash } = await hashSecret("4829");
    expect(salt.length).toBeGreaterThan(10);
    expect(hash.length).toBeGreaterThan(20);

    expect(await verifySecret("4829", salt, hash)).toBe(true);
    expect(await verifySecret("0000", salt, hash)).toBe(false);
  });

  it("validates and hashes 3x3 pattern sequences", async () => {
    expect(isValidPattern([0, 1, 2])).toBe(false);
    expect(isValidPattern([0, 1, 2, 2])).toBe(false);
    expect(isValidPattern([0, 1, 4, 7])).toBe(true);

    const seq = serializePattern([0, 1, 4, 7]);
    const { salt, hash } = await hashSecret(seq);
    expect(await verifySecret(seq, salt, hash)).toBe(true);
    expect(await verifySecret("0-1-4-8", salt, hash)).toBe(false);
  });
});
