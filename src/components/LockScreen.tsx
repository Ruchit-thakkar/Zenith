"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Fingerprint, KeyRound } from "lucide-react";
import { PatternGrid } from "@/components/PatternGrid";
import { PinKeypad } from "@/components/PinKeypad";
import { ZenithLogo } from "@/components/ZenithLogo";
import { useZenith } from "@/components/ZenithProvider";
import {
  BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_ATTEMPTS,
  isValidPattern,
  serializePattern,
  verifyBiometricCredentialSafe,
  verifySecret,
} from "@/lib/crypto";

export function LockScreen() {
  const { lockConfig, settings, updateLockConfig, unlockSession } = useZenith();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [showFallback, setShowFallback] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const hasFallback = Boolean(lockConfig.fallbackPinSalt && lockConfig.fallbackPinHash);
  const fallbackKind = lockConfig.fallbackType ?? (hasFallback ? "pin" : null);

  const lockoutRemainingMs =
    lockConfig.lockedUntil && lockConfig.lockedUntil > now
      ? lockConfig.lockedUntil - now
      : 0;
  const isLockedOut = lockoutRemainingMs > 0;
  const lockoutSeconds = Math.ceil(lockoutRemainingMs / 1000);

  useEffect(() => {
    if (!lockConfig.lockedUntil || lockConfig.lockedUntil <= Date.now()) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (lockConfig.lockedUntil && current >= lockConfig.lockedUntil) {
        void updateLockConfig({ failedAttempts: 0, lockedUntil: null });
        setError(null);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [lockConfig.lockedUntil, updateLockConfig]);

  const recordFailure = useCallback(
    (baseMessage: string) => {
      const nextAttempts = lockConfig.failedAttempts + 1;
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_DURATION_MS;
        void updateLockConfig({ failedAttempts: nextAttempts, lockedUntil: until });
        setNow(Date.now());
        setError("Too many incorrect attempts. Locked for 30 seconds.");
      } else {
        void updateLockConfig({ failedAttempts: nextAttempts });
        const remaining = MAX_FAILED_ATTEMPTS - nextAttempts;
        setError(
          `${baseMessage} (${remaining} ${remaining === 1 ? "attempt" : "attempts"} left)`
        );
      }
    },
    [lockConfig.failedAttempts, updateLockConfig]
  );

  const handlePinComplete = useCallback(
    async (candidate: string) => {
      if (isLockedOut || verifying) return;
      const salt =
        lockConfig.method === "biometric"
          ? lockConfig.fallbackPinSalt
          : lockConfig.salt;
      const hash =
        lockConfig.method === "biometric"
          ? lockConfig.fallbackPinHash
          : lockConfig.hash;
      if (!salt || !hash) return;

      setVerifying(true);
      setError(null);
      try {
        const ok = await verifySecret(candidate, salt, hash);
        if (ok) {
          void updateLockConfig({ failedAttempts: 0, lockedUntil: null });
          setPin("");
          setShowFallback(false);
          unlockSession();
        } else {
          setPin("");
          recordFailure("Incorrect PIN.");
        }
      } finally {
        setVerifying(false);
      }
    },
    [
      isLockedOut,
      verifying,
      lockConfig.method,
      lockConfig.salt,
      lockConfig.hash,
      lockConfig.fallbackPinSalt,
      lockConfig.fallbackPinHash,
      updateLockConfig,
      unlockSession,
      recordFailure,
    ]
  );

  const handlePatternComplete = useCallback(
    async (nodes: number[]) => {
      if (isLockedOut || verifying) return;
      if (!isValidPattern(nodes)) {
        setError("Connect at least 4 nodes.");
        return;
      }
      const salt =
        lockConfig.method === "biometric"
          ? lockConfig.fallbackPinSalt
          : lockConfig.salt;
      const hash =
        lockConfig.method === "biometric"
          ? lockConfig.fallbackPinHash
          : lockConfig.hash;
      if (!salt || !hash) return;

      setVerifying(true);
      setError(null);
      try {
        const ok = await verifySecret(serializePattern(nodes), salt, hash);
        if (ok) {
          void updateLockConfig({ failedAttempts: 0, lockedUntil: null });
          setShowFallback(false);
          unlockSession();
        } else {
          recordFailure("Incorrect pattern.");
        }
      } finally {
        setVerifying(false);
      }
    },
    [
      isLockedOut,
      verifying,
      lockConfig.method,
      lockConfig.salt,
      lockConfig.hash,
      lockConfig.fallbackPinSalt,
      lockConfig.fallbackPinHash,
      updateLockConfig,
      unlockSession,
      recordFailure,
    ]
  );

  const handleBiometricUnlock = useCallback(async () => {
    if (verifying || !lockConfig.webAuthnCredentialId) return;
    setVerifying(true);
    setError(null);
    try {
      const result = await verifyBiometricCredentialSafe(lockConfig.webAuthnCredentialId);
      if (result.verified) {
        unlockSession();
      } else {
        setError(result.error ?? BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE);
        if (hasFallback) {
          setShowFallback(true);
        }
      }
    } finally {
      setVerifying(false);
    }
  }, [verifying, lockConfig.webAuthnCredentialId, unlockSession, hasFallback]);

  const showPinPad =
    lockConfig.method === "pin" ||
    (lockConfig.method === "biometric" &&
      showFallback &&
      hasFallback &&
      fallbackKind === "pin");

  const showPatternGrid =
    lockConfig.method === "pattern" ||
    (lockConfig.method === "biometric" &&
      showFallback &&
      hasFallback &&
      fallbackKind === "pattern");

  return (
    <main className="min-h-dvh w-full flex flex-col items-center justify-center bg-[var(--bg)] px-4 py-8">
      <div className="w-full max-w-xs flex flex-col items-center text-center">
        <ZenithLogo size={56} variant={settings.logoVariant} />
        <h1 className="mt-4 text-[28px] font-semibold tracking-tight text-[var(--text-primary)]">
          Zenith
        </h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          {showPinPad && "Enter your 4-digit PIN"}
          {showPatternGrid && "Draw your unlock pattern"}
          {lockConfig.method === "biometric" &&
            !showFallback &&
            "Verify your device fingerprint to unlock"}
        </p>

        <div className="mt-6 w-full flex flex-col items-center gap-4">
          {showPinPad && (
            <PinKeypad
              value={pin}
              disabled={isLockedOut || verifying}
              onChange={setPin}
              onComplete={handlePinComplete}
            />
          )}

          {showPatternGrid && (
            <PatternGrid
              disabled={isLockedOut || verifying}
              onComplete={handlePatternComplete}
            />
          )}

          {lockConfig.method === "biometric" && !showFallback && (
            <button
              type="button"
              disabled={verifying}
              onClick={handleBiometricUnlock}
              className="mt-2 flex items-center gap-3 rounded-2xl bg-[var(--accent)] px-6 py-3.5 text-[16px] font-semibold text-[var(--accent-text)] disabled:opacity-50"
            >
              <Fingerprint className="h-5 w-5" aria-hidden="true" />
              <span>{verifying ? "Verifying..." : "Unlock with biometrics"}</span>
            </button>
          )}

          {lockConfig.method === "biometric" && hasFallback && (
            <button
              type="button"
              onClick={() => {
                setPin("");
                setError(null);
                setShowFallback((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--accent-label)] hover:underline"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {showFallback
                  ? "Back to biometric unlock"
                  : `Use fallback ${fallbackKind === "pattern" ? "pattern" : "PIN"}`}
              </span>
            </button>
          )}
        </div>

        <div className="mt-5 min-h-[24px]" role="alert" aria-live="polite">
          {isLockedOut ? (
            <p className="text-[14px] text-[var(--danger)]">
              Locked out. Try again in {lockoutSeconds}s.
            </p>
          ) : error ? (
            <p className="text-[14px] text-[var(--danger)]">{error}</p>
          ) : null}
        </div>
      </div>
    </main>
  );
}
