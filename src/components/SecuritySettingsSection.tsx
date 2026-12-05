"use client";

import React, { useEffect, useState } from "react";
import { Fingerprint, KeyRound, Lock, ShieldAlert } from "lucide-react";
import { PatternGrid } from "@/components/PatternGrid";
import { PinKeypad } from "@/components/PinKeypad";
import { useZenith } from "@/components/ZenithProvider";
import {
  hashSecret,
  isBiometricSupported,
  isValidPattern,
  isValidPin,
  registerBiometricCredential,
  serializePattern,
  verifyBiometricCredential,
  verifySecret,
} from "@/lib/crypto";
import type { LockMethod } from "@/types/zenith";

type FlowState =
  | { type: "idle" }
  | { type: "verify-current"; targetAction: "disable" | "setup-pin" | "setup-pattern" | "setup-biometric" }
  | { type: "setup-pin"; step: "enter" | "confirm"; firstPin: string }
  | { type: "setup-pattern"; step: "enter" | "confirm"; firstPattern: number[] };

const IDLE_OPTIONS = [
  { label: "Immediately when hidden", value: 0 },
  { label: "1 minute (default)", value: 60_000 },
  { label: "5 minutes", value: 300_000 },
  { label: "15 minutes", value: 900_000 },
];

export function SecuritySettingsSection() {
  const { lockConfig, updateLockConfig, lockSession } = useZenith();
  const [biometricAvailable, setBiometricAvailable] = useState(false);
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

  const runTargetAction = async (
    action: "disable" | "setup-pin" | "setup-pattern" | "setup-biometric"
  ) => {
    setFlowError(null);
    setFlowSuccess(null);
    setPinDraft("");

    if (action === "disable") {
      await updateLockConfig({
        lockEnabled: false,
        method: "none",
        salt: null,
        hash: null,
        webAuthnCredentialId: null,
        failedAttempts: 0,
        lockedUntil: null,
      });
      setFlow({ type: "idle" });
      setFlowSuccess("App Lock turned off.");
      return;
    }

    if (action === "setup-pin") {
      setFlow({ type: "setup-pin", step: "enter", firstPin: "" });
      return;
    }

    if (action === "setup-pattern") {
      setFlow({ type: "setup-pattern", step: "enter", firstPattern: [] });
      return;
    }

    if (action === "setup-biometric") {
      setBusy(true);
      try {
        const credId = await registerBiometricCredential();
        await updateLockConfig({
          lockEnabled: true,
          method: "biometric",
          salt: null,
          hash: null,
          webAuthnCredentialId: credId,
          failedAttempts: 0,
          lockedUntil: null,
        });
        setFlow({ type: "idle" });
        setFlowSuccess("Biometric unlock enabled.");
      } catch (err) {
        setFlowError(
          err instanceof Error ? err.message : "Failed to register biometric credential."
        );
      } finally {
        setBusy(false);
      }
    }
  };

  const beginAction = (
    targetAction: "disable" | "setup-pin" | "setup-pattern" | "setup-biometric"
  ) => {
    setFlowError(null);
    setFlowSuccess(null);
    setPinDraft("");
    if (lockConfig.method !== "none") {
      setFlow({ type: "verify-current", targetAction });
    } else {
      void runTargetAction(targetAction);
    }
  };

  const handleVerifyCurrentPin = async (candidate: string) => {
    if (flow.type !== "verify-current" || !lockConfig.salt || !lockConfig.hash) return;
    setBusy(true);
    setFlowError(null);
    try {
      const ok = await verifySecret(candidate, lockConfig.salt, lockConfig.hash);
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
    if (flow.type !== "verify-current" || !lockConfig.salt || !lockConfig.hash) return;
    setBusy(true);
    setFlowError(null);
    try {
      const ok = await verifySecret(
        serializePattern(nodes),
        lockConfig.salt,
        lockConfig.hash
      );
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
    if (flow.type !== "verify-current" || !lockConfig.webAuthnCredentialId) return;
    setBusy(true);
    setFlowError(null);
    try {
      const ok = await verifyBiometricCredential(lockConfig.webAuthnCredentialId);
      if (!ok) {
        setFlowError("Biometric verification failed.");
        return;
      }
      await runTargetAction(flow.targetAction);
    } catch {
      setFlowError("Biometric prompt was cancelled or failed.");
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
      setFlow({ type: "setup-pin", step: "confirm", firstPin: pin });
      return;
    }

    if (pin !== flow.firstPin) {
      setPinDraft("");
      setFlow({ type: "setup-pin", step: "enter", firstPin: "" });
      setFlowError("PINs did not match. Start again.");
      return;
    }

    setBusy(true);
    try {
      const { salt, hash } = await hashSecret(pin);
      await updateLockConfig({
        lockEnabled: true,
        method: "pin",
        salt,
        hash,
        webAuthnCredentialId: null,
        failedAttempts: 0,
        lockedUntil: null,
      });
      setPinDraft("");
      setFlow({ type: "idle" });
      setFlowSuccess("4-digit PIN saved.");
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
        method: "pattern",
        salt,
        hash,
        webAuthnCredentialId: null,
        failedAttempts: 0,
        lockedUntil: null,
      });
      setFlow({ type: "idle" });
      setFlowSuccess("Pattern lock saved.");
    } finally {
      setBusy(false);
    }
  };

  const methodLabel: Record<LockMethod, string> = {
    none: "Off",
    pin: "4-digit PIN",
    pattern: "Pattern lock",
    biometric: "Biometric unlock",
  };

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
            Security / App Lock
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

      {/* Plain-language security disclosures per PRD 5.3 */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-[12px] text-[var(--text-secondary)] space-y-1.5 leading-relaxed">
        <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
          <ShieldAlert className="h-4 w-4 text-[var(--accent-label)] shrink-0" aria-hidden="true" />
          <span>About App Lock</span>
        </div>
        <p>
          App Lock is a UI gate synced to your Zenith account so your lock preference
          follows you across devices. It keeps casual viewers out of an open session,
          and does not encrypt your Firestore documents client-side.
        </p>
        <p>
          A 4-digit PIN has only 10,000 combinations, so the 30-second lockout after
          5 wrong attempts is its main defense. Use a pattern or biometric unlock for
          stronger protection.
        </p>
      </div>

      {/* Method Selection Buttons */}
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

        {biometricAvailable && (
          <button
            type="button"
            disabled={busy}
            onClick={() => beginAction("setup-biometric")}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-50"
          >
            <Fingerprint className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>
              {lockConfig.method === "biometric"
                ? "Re-register biometrics"
                : "Enable biometrics"}
            </span>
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
                (flow.step === "enter" ? "Enter new 4-digit PIN" : "Confirm your 4-digit PIN")}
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
            <button
              type="button"
              disabled={busy}
              onClick={handleVerifyCurrentBiometric}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-[14px] font-semibold text-[var(--accent-text)]"
            >
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? "Verifying..." : "Verify with biometrics"}</span>
            </button>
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
