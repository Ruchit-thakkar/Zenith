"use client";

import React, { useEffect, useState } from "react";
import { Fingerprint, KeyRound, Lock, ShieldAlert } from "lucide-react";
import { PatternGrid } from "@/components/PatternGrid";
import { PinKeypad } from "@/components/PinKeypad";
import { useZenith } from "@/components/ZenithProvider";
import {
  BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE,
  BIOMETRIC_UNSUPPORTED_MESSAGE,
  hashSecret,
  isBiometricSupported,
  isValidPattern,
  isValidPin,
  serializePattern,
  verifyDeviceBiometric,
  verifySecret,
} from "@/lib/crypto";
import type { LockMethod } from "@/types/zenith";

type FlowState =
  | { type: "idle" }
  | {
      type: "verify-current";
      targetAction:
        | "disable"
        | "disable-biometric"
        | "setup-pin"
        | "setup-pattern"
        | "setup-biometric"
        | "setup-fallback-pin";
    }
  | { type: "setup-pin"; step: "enter" | "confirm"; firstPin: string; isFallback?: boolean }
  | { type: "setup-pattern"; step: "enter" | "confirm"; firstPattern: number[] };

const IDLE_OPTIONS = [
  { label: "Immediately when hidden", value: 0 },
  { label: "1 minute (default)", value: 60_000 },
  { label: "5 minutes", value: 300_000 },
  { label: "15 minutes", value: 900_000 },
];

export function SecuritySettingsSection() {
  const { user, lockConfig, updateLockConfig, lockSession } = useZenith();
  const [biometricAvailable, setBiometricAvailable] = useState<boolean | null>(null);
  const [flow, setFlow] = useState<FlowState>({ type: "idle" });
  const [pinDraft, setPinDraft] = useState("");
  const [flowError, setFlowError] = useState<string | null>(null);
  const [flowSuccess, setFlowSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void isBiometricSupported().then((supported) => {
      if (active) setBiometricAvailable(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  const resetFlow = () => {
    setFlow({ type: "idle" });
    setPinDraft("");
    setFlowError(null);
  };

  const hasFallback = Boolean(lockConfig.fallbackPinSalt && lockConfig.fallbackPinHash);
  const fallbackKind = lockConfig.fallbackType ?? (hasFallback ? "pin" : null);

  const runTargetAction = async (
    action:
      | "disable"
      | "disable-biometric"
      | "setup-pin"
      | "setup-pattern"
      | "setup-biometric"
      | "setup-fallback-pin"
  ) => {
    setFlowError(null);
    setFlowSuccess(null);
    setPinDraft("");

    if (action === "disable") {
      try {
        await updateLockConfig({
          lockEnabled: false,
          biometricEnabled: false,
          method: "none",
          salt: null,
          hash: null,
          fallbackType: null,
          fallbackPinSalt: null,
          fallbackPinHash: null,
          failedAttempts: 0,
          lockedUntil: null,
        });
        setFlow({ type: "idle" });
        setFlowSuccess("App Lock turned off.");
      } catch (err) {
        setFlowError(err instanceof Error ? err.message : "Failed to turn lock off.");
      }
      return;
    }

    if (action === "disable-biometric") {
      try {
        if (hasFallback && fallbackKind) {
          await updateLockConfig({
            lockEnabled: true,
            biometricEnabled: false,
            method: fallbackKind,
            salt: lockConfig.fallbackPinSalt,
            hash: lockConfig.fallbackPinHash,
            failedAttempts: 0,
            lockedUntil: null,
          });
          setFlow({ type: "idle" });
          setFlowSuccess(
            `Biometrics disabled. Reverted to Master ${fallbackKind === "pattern" ? "Pattern" : "PIN"}.`
          );
        } else {
          await updateLockConfig({
            lockEnabled: false,
            biometricEnabled: false,
            method: "none",
            salt: null,
            hash: null,
            failedAttempts: 0,
            lockedUntil: null,
          });
          setFlow({ type: "idle" });
          setFlowSuccess("Biometric lock disabled.");
        }
      } catch (err) {
        setFlowError(err instanceof Error ? err.message : "Failed to disable biometrics.");
      }
      return;
    }

    if (action === "setup-pin") {
      setFlow({ type: "setup-pin", step: "enter", firstPin: "", isFallback: false });
      return;
    }

    if (action === "setup-fallback-pin") {
      setFlow({ type: "setup-pin", step: "enter", firstPin: "", isFallback: true });
      return;
    }

    if (action === "setup-pattern") {
      setFlow({ type: "setup-pattern", step: "enter", firstPattern: [] });
      return;
    }

    if (action === "setup-biometric") {
      if (biometricAvailable === false) {
        setFlowError(BIOMETRIC_UNSUPPORTED_MESSAGE);
        return;
      }

      setBusy(true);
      try {
        const result = await verifyDeviceBiometric(user?.email ?? "zenith-device-check");
        if (!result.verified) {
          setFlow({ type: "idle" });
          setFlowError(result.error ?? BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE);
          return;
        }

        // Preserve existing PIN or Pattern as Master fallback recovery method
        const preservedType =
          lockConfig.method === "pin" || lockConfig.method === "pattern"
            ? lockConfig.method
            : lockConfig.fallbackType;
        const preservedSalt =
          lockConfig.method === "pin" || lockConfig.method === "pattern"
            ? lockConfig.salt
            : lockConfig.fallbackPinSalt;
        const preservedHash =
          lockConfig.method === "pin" || lockConfig.method === "pattern"
            ? lockConfig.hash
            : lockConfig.fallbackPinHash;

        await updateLockConfig({
          lockEnabled: true,
          biometricEnabled: true,
          method: "biometric",
          salt: null,
          hash: null,
          fallbackType: preservedType,
          fallbackPinSalt: preservedSalt,
          fallbackPinHash: preservedHash,
          failedAttempts: 0,
          lockedUntil: null,
        });
        setFlow({ type: "idle" });
        setFlowSuccess("Device fingerprint lock enabled.");
      } catch (err) {
        setFlow({ type: "idle" });
        setFlowError(
          err instanceof Error ? err.message : BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE
        );
      } finally {
        setBusy(false);
      }
    }
  };

  const beginAction = (
    targetAction:
      | "disable"
      | "disable-biometric"
      | "setup-pin"
      | "setup-pattern"
      | "setup-biometric"
      | "setup-fallback-pin"
  ) => {
    setFlowError(null);
    setFlowSuccess(null);
    setPinDraft("");
    // Enabling biometrics already prompts the native OS sensor directly when unlocked
    if (lockConfig.method !== "none" && targetAction !== "setup-biometric") {
      setFlow({ type: "verify-current", targetAction });
    } else if (lockConfig.method !== "none" && targetAction === "setup-biometric") {
      if (lockConfig.method === "biometric") {
        void runTargetAction("disable-biometric");
      } else {
        setFlow({ type: "verify-current", targetAction });
      }
    } else {
      void runTargetAction(targetAction);
    }
  };

  const handleVerifyCurrentPin = async (candidate: string) => {
    if (flow.type !== "verify-current") return;
    const salt =
      lockConfig.method === "pin" ? lockConfig.salt : lockConfig.fallbackPinSalt;
    const hash =
      lockConfig.method === "pin" ? lockConfig.hash : lockConfig.fallbackPinHash;
    if (!salt || !hash) return;

    setBusy(true);
    setFlowError(null);
    try {
      const ok = await verifySecret(candidate, salt, hash);
      setPinDraft("");
      if (!ok) {
        setFlowError("Current PIN is incorrect.");
        return;
      }
      await runTargetAction(flow.targetAction);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCurrentPattern = async (nodes: number[]) => {
    if (flow.type !== "verify-current") return;
    const salt =
      lockConfig.method === "pattern" ? lockConfig.salt : lockConfig.fallbackPinSalt;
    const hash =
      lockConfig.method === "pattern" ? lockConfig.hash : lockConfig.fallbackPinHash;
    if (!salt || !hash) return;

    setBusy(true);
    setFlowError(null);
    try {
      const ok = await verifySecret(serializePattern(nodes), salt, hash);
      if (!ok) {
        setFlowError("Current pattern is incorrect.");
        return;
      }
      await runTargetAction(flow.targetAction);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCurrentBiometric = async () => {
    if (flow.type !== "verify-current") return;
    setBusy(true);
    setFlowError(null);
    try {
      const result = await verifyDeviceBiometric(user?.email ?? "zenith-device-check");
      if (!result.verified) {
        setFlowError(result.error ?? BIOMETRIC_UNAVAILABLE_FALLBACK_MESSAGE);
        return;
      }
      await runTargetAction(flow.targetAction);
    } finally {
      setBusy(false);
    }
  };

  const handlePinSetupComplete = async (pin: string) => {
    if (flow.type !== "setup-pin") return;
    setFlowError(null);
    if (!isValidPin(pin)) {
      setPinDraft("");
      setFlowError("PIN must be 4 digits.");
      return;
    }

    if (flow.step === "enter") {
      setPinDraft("");
      setFlow({ ...flow, step: "confirm", firstPin: pin });
      return;
    }

    if (pin !== flow.firstPin) {
      setPinDraft("");
      setFlow({ ...flow, step: "enter", firstPin: "" });
      setFlowError("PINs did not match. Start again.");
      return;
    }

    setBusy(true);
    try {
      const { salt, hash } = await hashSecret(pin);
      if (flow.isFallback) {
        await updateLockConfig({
          fallbackType: "pin",
          fallbackPinSalt: salt,
          fallbackPinHash: hash,
        });
        setPinDraft("");
        setFlow({ type: "idle" });
        setFlowSuccess("Master fallback PIN saved.");
      } else {
        await updateLockConfig({
          lockEnabled: true,
          biometricEnabled: false,
          method: "pin",
          salt,
          hash,
          fallbackType: "pin",
          fallbackPinSalt: salt,
          fallbackPinHash: hash,
          failedAttempts: 0,
          lockedUntil: null,
        });
        setPinDraft("");
        setFlow({ type: "idle" });
        setFlowSuccess("4-digit PIN saved.");
      }
    } catch (err) {
      setFlowError(err instanceof Error ? err.message : "Failed to save PIN.");
    } finally {
      setBusy(false);
    }
  };

  const handlePatternSetupComplete = async (nodes: number[]) => {
    if (flow.type !== "setup-pattern") return;
    setFlowError(null);
    if (!isValidPattern(nodes)) {
      setFlowError("Connect at least 4 nodes.");
      return;
    }

    if (flow.step === "enter") {
      setFlow({ type: "setup-pattern", step: "confirm", firstPattern: nodes });
      return;
    }

    if (serializePattern(nodes) !== serializePattern(flow.firstPattern)) {
      setFlow({ type: "setup-pattern", step: "enter", firstPattern: [] });
      setFlowError("Patterns did not match. Draw your pattern again.");
      return;
    }

    setBusy(true);
    try {
      const { salt, hash } = await hashSecret(serializePattern(nodes));
      await updateLockConfig({
        lockEnabled: true,
        biometricEnabled: false,
        method: "pattern",
        salt,
        hash,
        fallbackType: "pattern",
        fallbackPinSalt: salt,
        fallbackPinHash: hash,
        failedAttempts: 0,
        lockedUntil: null,
      });
      setFlow({ type: "idle" });
      setFlowSuccess("Pattern lock saved.");
    } catch (err) {
      setFlowError(err instanceof Error ? err.message : "Failed to save pattern lock.");
    } finally {
      setBusy(false);
    }
  };

  const methodLabel: Record<LockMethod, string> = {
    none: "Off",
    pin: "4-digit PIN",
    pattern: "Pattern lock",
    biometric: "Device fingerprint / biometrics",
  };

  const isBiometricOn = lockConfig.biometricEnabled || lockConfig.method === "biometric";

  return (
    <section
      aria-labelledby="settings-security-heading"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="settings-security-heading"
            className="text-[16px] font-semibold text-[var(--text-primary)]"
          >
            App Security
          </h2>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            Current status:{" "}
            <span className="font-semibold text-[var(--text-primary)]">
              {methodLabel[lockConfig.method]}
            </span>
          </p>
        </div>
        {lockConfig.method !== "none" && (
          <button
            type="button"
            onClick={lockSession}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>Lock now</span>
          </button>
        )}
      </div>

      {/* Direct OS Biometrics Toggle */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Fingerprint className="h-5 w-5 text-[var(--accent-label)] shrink-0" aria-hidden="true" />
            <div>
              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                Use Device Fingerprint
              </p>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Uses your device&apos;s built-in fingerprint or biometric lock directly.
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isBiometricOn}
            aria-label="Enable Biometrics"
            disabled={busy || biometricAvailable !== true}
            onClick={() =>
              beginAction(isBiometricOn ? "disable-biometric" : "setup-biometric")
            }
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:opacity-40 ${
              isBiometricOn
                ? "border-[var(--accent)] bg-[var(--accent)]"
                : "border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                isBiometricOn
                  ? "translate-x-6 bg-[var(--accent-text)]"
                  : "translate-x-1 bg-[var(--text-secondary)]"
              }`}
            />
          </button>
        </div>

        {biometricAvailable === false && (
          <p className="text-[12px] text-[var(--text-secondary)]" role="status">
            {BIOMETRIC_UNSUPPORTED_MESSAGE}
          </p>
        )}
      </div>

      {/* Plain-language security disclosures */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-[12px] text-[var(--text-secondary)] space-y-1.5 leading-relaxed">
        <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
          <ShieldAlert className="h-4 w-4 text-[var(--accent-label)] shrink-0" aria-hidden="true" />
          <span>About App Lock</span>
        </div>
        <p>
          App Lock is a UI gate synced to your Zenith account. Set a Master PIN or
          Pattern so you always have a fallback if biometrics are unavailable in a
          browser window.
        </p>
      </div>

      {/* PIN / Pattern / Disable Buttons */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => beginAction("setup-pin")}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
        >
          <KeyRound className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
          <span>{lockConfig.method === "pin" ? "Change PIN" : "Set 4-digit PIN"}</span>
        </button>

        <button
          type="button"
          onClick={() => beginAction("setup-pattern")}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
        >
          <Lock className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
          <span>
            {lockConfig.method === "pattern" ? "Change pattern" : "Set pattern lock"}
          </span>
        </button>

        {isBiometricOn && (
          <button
            type="button"
            onClick={() => beginAction("setup-fallback-pin")}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <KeyRound className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>{hasFallback ? "Change Master PIN" : "Set Master PIN"}</span>
          </button>
        )}

        {lockConfig.method !== "none" && (
          <button
            type="button"
            onClick={() => beginAction("disable")}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-[14px] font-semibold text-[var(--danger)] hover:bg-[var(--surface-hover)]"
          >
            Turn lock off
          </button>
        )}
      </div>

      {isBiometricOn && (
        <p className="text-[12px] text-[var(--text-secondary)]">
          {hasFallback
            ? `Master ${fallbackKind === "pattern" ? "Pattern" : "PIN"} fallback is configured.`
            : "Tip: Set a Master PIN so you can still unlock if biometrics are unavailable."}
        </p>
      )}

      {/* Idle Timeout */}
      {lockConfig.method !== "none" && (
        <div className="pt-1">
          <label
            htmlFor="lock-idle-timeout"
            className="block text-[14px] font-semibold text-[var(--text-primary)] mb-1.5"
          >
            Relock after returning from background
          </label>
          <select
            id="lock-idle-timeout"
            value={lockConfig.idleTimeoutMs}
            onChange={(e) =>
              void updateLockConfig({ idleTimeoutMs: Number(e.target.value) })
            }
            className="w-full sm:w-64 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-[14px] text-[var(--text-primary)]"
          >
            {IDLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Interactive Setup / Verification Flow */}
      {flow.type !== "idle" && (
        <div className="rounded-2xl border border-[var(--accent)] bg-[var(--bg)] p-4 flex flex-col items-center gap-4">
          <div className="w-full flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              {flow.type === "verify-current" && "Verify current lock to continue"}
              {flow.type === "setup-pin" &&
                (flow.step === "enter"
                  ? flow.isFallback
                    ? "Enter Master 4-digit PIN"
                    : "Enter new 4-digit PIN"
                  : "Confirm your 4-digit PIN")}
              {flow.type === "setup-pattern" &&
                (flow.step === "enter"
                  ? "Draw your new pattern"
                  : "Draw the pattern again to confirm")}
            </h3>
            <button
              type="button"
              onClick={resetFlow}
              className="text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          </div>

          {flow.type === "verify-current" && lockConfig.method === "pin" && (
            <PinKeypad
              value={pinDraft}
              disabled={busy}
              onChange={setPinDraft}
              onComplete={handleVerifyCurrentPin}
            />
          )}

          {flow.type === "verify-current" && lockConfig.method === "pattern" && (
            <PatternGrid
              disabled={busy}
              label="Draw current unlock pattern"
              onComplete={handleVerifyCurrentPattern}
            />
          )}

          {flow.type === "verify-current" && lockConfig.method === "biometric" && (
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleVerifyCurrentBiometric}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-[14px] font-semibold text-[var(--accent-text)]"
              >
                <Fingerprint className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? "Verifying..." : "Verify with device fingerprint"}</span>
              </button>
              {hasFallback && fallbackKind === "pin" && (
                <div className="w-full pt-2 border-t border-[var(--border)] flex flex-col items-center gap-2">
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    Or verify with Master PIN
                  </span>
                  <PinKeypad
                    value={pinDraft}
                    disabled={busy}
                    onChange={setPinDraft}
                    onComplete={handleVerifyCurrentPin}
                  />
                </div>
              )}
              {hasFallback && fallbackKind === "pattern" && (
                <div className="w-full pt-2 border-t border-[var(--border)] flex flex-col items-center gap-2">
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    Or verify with Master Pattern
                  </span>
                  <PatternGrid
                    disabled={busy}
                    label="Draw Master Pattern"
                    onComplete={handleVerifyCurrentPattern}
                  />
                </div>
              )}
            </div>
          )}

          {flow.type === "setup-pin" && (
            <PinKeypad
              value={pinDraft}
              disabled={busy}
              onChange={setPinDraft}
              onComplete={handlePinSetupComplete}
            />
          )}

          {flow.type === "setup-pattern" && (
            <PatternGrid
              disabled={busy}
              label="Draw new unlock pattern"
              onComplete={handlePatternSetupComplete}
            />
          )}
        </div>
      )}

      {flowError && (
        <p className="text-[14px] text-[var(--danger)]" role="alert">
          {flowError}
        </p>
      )}
      {flowSuccess && (
        <p className="text-[14px] text-[var(--accent-label)]" role="status">
          {flowSuccess}
        </p>
      )}
    </section>
  );
}
