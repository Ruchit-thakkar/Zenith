"use client";

import React, { useState } from "react";
import { Mail, ShieldAlert } from "lucide-react";
import { SecurityVerifyModal } from "@/components/SecurityVerifyModal";
import { useZenith } from "@/components/ZenithProvider";
import { normalizeEmail, validateBackupEmail } from "@/lib/validation";

type PendingAction =
  | { type: "save"; email: string }
  | { type: "remove" }
  | null;

export function BackupEmailSection() {
  const {
    user,
    primaryEmail,
    isBackupSession,
    backupEmail,
    lockConfig,
    saveBackupEmailAddress,
    removeBackupEmailAddress,
  } = useZenith();

  const [inputEmail, setInputEmail] = useState("");
  const [editing, setEditing] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isSecurityActive = lockConfig.lockEnabled && lockConfig.method !== "none";
  const accountPrimaryEmail = primaryEmail ?? user?.email ?? null;

  const commitAction = async (action: PendingAction) => {
    if (!action) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      if (action.type === "save") {
        const saved = await saveBackupEmailAddress(action.email);
        setInputEmail("");
        setEditing(false);
        setSuccess(`Backup email saved: ${saved}`);
      } else {
        await removeBackupEmailAddress();
        setInputEmail("");
        setEditing(false);
        setSuccess("Backup email removed.");
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const targetPath =
        action.type === "save"
          ? `users/${user?.uid ?? "unknown"} & backupEmails/${action.email}`
          : `users/${user?.uid ?? "unknown"}`;
      console.error(
        `[Zenith] BackupEmailSection error (code=${code ?? "none"}, path=${targetPath}):`,
        err
      );
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update backup email. Please try again."
      );
    } finally {
      setBusy(false);
      setPendingAction(null);
    }
  };

  const triggerProtectedAction = (action: NonNullable<PendingAction>) => {
    if (isSecurityActive) {
      setPendingAction(action);
    } else {
      void commitAction(action);
    }
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const check = validateBackupEmail(inputEmail, accountPrimaryEmail);
    if (!check.valid) {
      setError(check.error ?? "Invalid backup email.");
      return;
    }

    if (backupEmail && normalizeEmail(backupEmail) === check.value) {
      setError("Enter a different backup email address.");
      return;
    }

    triggerProtectedAction({ type: "save", email: check.value });
  };

  const handleRemoveClick = () => {
    setError(null);
    setSuccess(null);
    triggerProtectedAction({ type: "remove" });
  };

  if (isBackupSession) {
    return (
      <section
        aria-labelledby="settings-backup-email-heading"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2"
      >
        <h3
          id="settings-backup-email-heading"
          className="text-[16px] font-semibold text-[var(--text-primary)]"
        >
          Backup Email
        </h3>
        <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
          Signed in via backup email ({" "}
          <span className="font-semibold text-[var(--text-primary)]">
            {user?.email}
          </span>
          ) for primary account{" "}
          <span className="font-semibold text-[var(--text-primary)]">
            {accountPrimaryEmail}
          </span>
          . Only the primary account can change or remove the backup email.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="settings-backup-email-heading"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
    >
      <div>
        <h3
          id="settings-backup-email-heading"
          className="text-[16px] font-semibold text-[var(--text-primary)]"
        >
          Backup Email
        </h3>
        <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
          Sign in with a secondary Google or email account to access this same Zenith workspace.
        </p>
      </div>

      {backupEmail && !editing ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Mail className="h-4 w-4 text-[var(--accent-label)] shrink-0" aria-hidden="true" />
            <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
              {backupEmail}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setInputEmail(backupEmail);
                setEditing(true);
                setError(null);
                setSuccess(null);
              }}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              Change
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleRemoveClick}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-semibold text-[var(--danger)] hover:bg-[var(--surface-hover)]"
            >
              Remove
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSaveSubmit} noValidate className="space-y-3">
          <div>
            <label htmlFor="backup-email-input" className="sr-only">
              Backup email address
            </label>
            <input
              id="backup-email-input"
              type="email"
              value={inputEmail}
              onChange={(e) => setInputEmail(e.target.value)}
              onFocus={(e) =>
                e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" })
              }
              placeholder="Add a secondary backup email"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[var(--accent)] px-4 py-2 text-[14px] font-semibold text-[var(--accent-text)] hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Saving..." : "Save Backup Email"}
            </button>

            {editing && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setInputEmail("");
                  setError(null);
                }}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-[14px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {!isSecurityActive && (
        <div className="flex items-start gap-2 text-[12px] text-[var(--text-secondary)]">
          <ShieldAlert className="h-4 w-4 text-[var(--accent-label)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Tip: Enable App Security (PIN, pattern, or biometrics) below to require
            verification before changing your backup email.
          </span>
        </div>
      )}

      {error && (
        <p className="text-[13px] text-[var(--danger)]" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="text-[13px] text-[var(--accent-label)]" role="status">
          {success}
        </p>
      )}

      <SecurityVerifyModal
        open={pendingAction !== null}
        title="Verify identity"
        description={
          pendingAction?.type === "remove"
            ? "Confirm your App Security lock to remove your backup email."
            : "Confirm your App Security lock to save this backup email."
        }
        onCancel={() => setPendingAction(null)}
        onVerified={() => commitAction(pendingAction)}
      />
    </section>
  );
}
