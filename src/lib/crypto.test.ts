import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE,
  hashSecret,
  isValidPattern,
  isValidPin,
  registerBiometricCredential,
  serializePattern,
  verifyBiometricCredentialSafe,
  verifySecret,
} from "@/lib/crypto";

describe("crypto & lock validation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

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

  it("uses residentKey discouraged & platform attachment for WebAuthn and handles NotReadableError gracefully", async () => {
    const createMock = vi.fn().mockResolvedValue({
      rawId: new Uint8Array([1, 2, 3, 4]).buffer,
    });
    const getMock = vi
      .fn()
      .mockRejectedValue(
        new DOMException(
          "An unknown error occurred while talking to the credential manager.",
          "NotReadableError"
        )
      );

    Object.defineProperty(navigator, "credentials", {
      configurable: true,
      value: { create: createMock, get: getMock },
    });

    const credId = await registerBiometricCredential("user@zenith.app");
    expect(credId).toBe("AQIDBA");

    const createArgs = createMock.mock.calls[0][0] as CredentialCreationOptions;
    expect(createArgs.publicKey?.authenticatorSelection).toEqual({
      authenticatorAttachment: "platform",
      residentKey: "discouraged",
      userVerification: "required",
    });
    expect(createArgs.publicKey?.attestation).toBe("none");

    const verifyRes = await verifyBiometricCredentialSafe(credId);
    expect(verifyRes.verified).toBe(false);
    expect(verifyRes.error).toBe(BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE);
  });
});
