"use client";

import React, { useEffect, useState } from "react";
import { Fingerprint, KeyRound, ShieldCheck, X } from "lucide-react";
import { PatternGrid } from "@/components/PatternGrid";
import { PinKeypad } from "@/components/PinKeypad";
import { useZenith } from "@/components/ZenithProvider";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import {
  BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_ATTEMPTS,
  isValidPattern,
  serializePattern,
  verifyBiometricCredentialSafe,
  verifySecret,
} from "@/lib/crypto";

interface SecurityVerifyModalProps {
  open: boolean;
  title: string;
  description: string;
  onVerified: () => void | Promise<void>;
  onCancel: () => void;
}

export function SecurityVerifyModal({
  open,
  title,
  description,
  onVerified,
  onCancel,
}: SecurityVerifyModalProps) {
  const { lockConfig, updateLockConfig } = useZenith();
  const { viewportHeight } = useVisualViewport();

  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [showFallback, setShowFallback] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const hasFallback = Boolean(lockConfig.fallbackPinSalt && lockConfig.fallbackPinHash);
  const fallbackKind = lockConfig.fallbackType ?? (hasFallback ? "pin" : null);

  useEffect(() => {
    if (!open) {
      setPin("");
      setError(null);
      setVerifying(false);
      setShowFallback(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  useEffect(() => {
    if (!open || !lockConfig.lockedUntil || lockConfig.lockedUntil <= Date.now()) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (lockConfig.lockedUntil && current >= lockConfig.lockedUntil) {
        void updateLockConfig({ failedAttempts: 0, lockedUntil: null });
        setError(null);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [open, lockConfig.lockedUntil, updateLockConfig]);

  if (!open) return null;

  const lockoutRemainingMs =
    lockConfig.lockedUntil && lockConfig.lockedUntil > now
      ? lockConfig.lockedUntil - now
      : 0;
  const isLockedOut = lockoutRemainingMs > 0;
  const lockoutSeconds = Math.ceil(lockoutRemainingMs / 1000);

  const recordFailure = (baseMessage: string) => {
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
  };

  const handlePinComplete = async (candidate: string) => {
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
        await onVerified();
      } else {
        setPin("");
        recordFailure("Incorrect PIN.");
      }
    } finally {
      setVerifying(false);
    }
  };

  const handlePatternComplete = async (nodes: number[]) => {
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
        await onVerified();
      } else {
        recordFailure("Incorrect pattern.");
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleBiometricVerify = async () => {
    if (verifying || !lockConfig.webAuthnCredentialId) return;
    setVerifying(true);
    setError(null);
    try {
      const result = await verifyBiometricCredentialSafe(lockConfig.webAuthnCredentialId);
      if (result.verified) {
        await onVerified();
      } else {
        setError(result.error ?? BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE);
        if (hasFallback) {
          setShowFallback(true);
        }
      }
    } finally {
      setVerifying(false);
    }
  };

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

  const maxModalHeight = viewportHeight ? `${Math.max(280, viewportHeight - 24)}px` : "90dvh";

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-verify-title"
    >
      <div
        style={{ maxHeight: maxModalHeight }}
        className="w-full max-w-sm overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-label)] shrink-0" aria-hidden="true" />
            <h2
              id="security-verify-title"
              className="text-[16px] font-semibold text-[var(--text-primary)]"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel security verification"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-3 text-[13px] text-[var(--text-secondary)]">{description}</p>

        <div className="mt-5 flex flex-col items-center gap-4">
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
              label="Draw pattern to confirm"
              onComplete={handlePatternComplete}
            />
          )}

          {lockConfig.method === "biometric" && !showFallback && (
            <button
              type="button"
              disabled={verifying}
              onClick={handleBiometricVerify}
              className="inline-flex items-center gap-2.5 rounded-xl bg-[var(--accent)] px-5 py-3 text-[14px] font-semibold text-[var(--accent-text)] disabled:opacity-50"
            >
              <Fingerprint className="h-5 w-5" aria-hidden="true" />
              <span>{verifying ? "Verifying..." : "Verify with biometrics"}</span>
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
                  ? "Use biometrics instead"
                  : `Use fallback ${fallbackKind === "pattern" ? "pattern" : "PIN"}`}
              </span>
            </button>
          )}
        </div>

        <div className="mt-4 min-h-[20px] text-center" role="alert" aria-live="polite">
          {isLockedOut ? (
            <p className="text-[13px] text-[var(--danger)]">
              Locked out. Try again in {lockoutSeconds}s.
            </p>
          ) : error ? (
            <p className="text-[13px] text-[var(--danger)]">{error}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
