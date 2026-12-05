const PBKDF2_ITERATIONS = 120_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 30_000;

export const BIOMETRIC_UNSUPPORTED_MESSAGE =
  "No device fingerprint/biometric lock detected on this device. Please use PIN or Pattern lock.";

export const BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE =
  "Device fingerprint prompt was blocked or unavailable in this browser window. Unlock with your PIN/Pattern instead.";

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

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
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

/**
 * Confirms device ownership using the OS's existing platform biometric
 * (Android Fingerprint/Face or Windows Hello) with residentKey: "discouraged"
 * and attestation: "none" to avoid OS credential manager NotReadableError.
 */
export async function registerBiometricCredential(userLabel = "zenith-user"): Promise<string> {
  if (typeof navigator === "undefined" || !navigator.credentials?.create) {
    throw new Error(BIOMETRIC_UNSUPPORTED_MESSAGE);
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: "Zenith",
          id: window.location.hostname,
        },
        user: {
          id: userId,
          name: userLabel,
          displayName: userLabel,
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          residentKey: "discouraged",
          userVerification: "required",
        },
        timeout: 60_000,
        attestation: "none",
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      throw new Error(BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE);
    }

    return bytesToBase64Url(new Uint8Array(credential.rawId));
  } catch {
    // Gracefully handle NotReadableError, NotAllowedError, SecurityError, etc.
    throw new Error(BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE);
  }
}

export interface BiometricVerifyResult {
  verified: boolean;
  error?: string;
}

export async function verifyBiometricCredentialSafe(
  credentialIdBase64Url: string
): Promise<BiometricVerifyResult> {
  if (typeof navigator === "undefined" || !navigator.credentials?.get) {
    return { verified: false, error: BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE };
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const credentialId = base64ToBytes(credentialIdBase64Url);

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [
          {
            id: credentialId as BufferSource,
            type: "public-key",
            transports: ["internal"],
          },
        ],
        userVerification: "required",
        timeout: 60_000,
      },
    });

    if (assertion !== null) {
      return { verified: true };
    }
    return { verified: false, error: BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE };
  } catch {
    return { verified: false, error: BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE };
  }
}

export async function verifyBiometricCredential(
  credentialIdBase64Url: string
): Promise<boolean> {
  const res = await verifyBiometricCredentialSafe(credentialIdBase64Url);
  return res.verified;
}
