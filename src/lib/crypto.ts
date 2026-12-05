const PBKDF2_ITERATIONS = 120_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 30_000;

export const BIOMETRIC_UNSUPPORTED_MESSAGE =
  "Device fingerprint scanner not available on this device";

export const BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE =
  "Fingerprint verification canceled or unavailable in this window. Please unlock using your Zenith Master PIN or Pattern.";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLength);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function generateSalt(): string {
  const bytes = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

export async function deriveSecretHash(secret: string, saltBase64: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );

  const saltBytes = base64ToBytes(saltBase64);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    HASH_BITS
  );

  return bytesToBase64(new Uint8Array(derivedBits));
}

export async function hashSecret(secret: string): Promise<{ salt: string; hash: string }> {
  const salt = generateSalt();
  const hash = await deriveSecretHash(secret, salt);
  return { salt, hash };
}

export async function verifySecret(
  secret: string,
  saltBase64: string,
  expectedHashBase64: string
): Promise<boolean> {
  try {
    const candidateHash = await deriveSecretHash(secret, saltBase64);
    const a = base64ToBytes(candidateHash);
    const b = base64ToBytes(expectedHashBase64);
    return constantTimeEqual(a, b);
  } catch {
    return false;
  }
}

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export function serializePattern(nodes: number[]): string {
  return nodes.join("-");
}

export function isValidPattern(nodes: number[]): boolean {
  if (nodes.length < 4 || nodes.length > 9) return false;
  const seen = new Set<number>();
  for (const node of nodes) {
    if (!Number.isInteger(node) || node < 0 || node > 8) return false;
    if (seen.has(node)) return false;
    seen.add(node);
  }
  return true;
}

export async function isBiometricSupported(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!window.isSecureContext) return false;
  if (
    typeof PublicKeyCredential === "undefined" ||
    typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== "function"
  ) {
    return false;
  }
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export interface BiometricVerifyResult {
  verified: boolean;
  error?: string;
}

/**
 * Stateless Krio-style native OS biometric verification:
 * Invokes navigator.credentials.create() with residentKey: "discouraged" and
 * requireResidentKey: false, discarding the returned credential immediately.
 * Resolving with userVerification: "required" proves the device owner's
 * built-in OS fingerprint/biometric matched without touching the credential manager.
 */
export async function verifyDeviceBiometric(
  userLabel = "zenith-device-check"
): Promise<BiometricVerifyResult> {
  if (typeof navigator === "undefined" || !navigator.credentials?.create) {
    return { verified: false, error: BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE };
  }

  const challenge = new Uint8Array(16);
  crypto.getRandomValues(challenge);
  const ephemeralUserId = new Uint8Array(16);
  crypto.getRandomValues(ephemeralUserId);

  try {
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: "Zenith",
          id: window.location.hostname,
        },
        user: {
          id: ephemeralUserId,
          name: userLabel,
          displayName: "Zenith Device Verification",
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          residentKey: "discouraged",
          requireResidentKey: false,
          userVerification: "required",
        },
        timeout: 60_000,
        attestation: "none",
      },
    });

    if (credential !== null) {
      // Discard credential immediately; OS userVerification match is sufficient
      return { verified: true };
    }

    return { verified: false, error: BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE };
  } catch {
    // Cleanly handle NotAllowedError, NotReadableError, SecurityError, etc.
    return { verified: false, error: BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE };
  }
}
