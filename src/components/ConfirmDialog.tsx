"use client";

import React, { useEffect, useState } from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  requiredPhrase?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  requiredPhrase,
  destructive = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setTyped("");
      setBusy(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  const phraseMatched = requiredPhrase ? typed.trim() === requiredPhrase : true;

  const handleConfirm = async () => {
    if (!phraseMatched || busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl">
        <h2
          id="confirm-dialog-title"
          className="text-[20px] font-semibold text-[var(--text-primary)]"
        >
          {title}
        </h2>
        <p className="mt-2 text-[14px] text-[var(--text-secondary)] leading-relaxed">
          {description}
        </p>

        {requiredPhrase && (
          <div className="mt-4">
            <label
              htmlFor="confirm-phrase-input"
              className="block text-[12px] text-[var(--text-secondary)] mb-1.5"
            >
              Type <span className="font-semibold text-[var(--text-primary)]">{requiredPhrase}</span> to confirm
            </label>
            <input
              id="confirm-phrase-input"
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[14px] text-[var(--text-primary)]"
            />
          </div>
        )}

        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!phraseMatched || busy}
            className={`rounded-xl px-4 py-2 text-[14px] font-semibold transition-opacity disabled:opacity-40 ${
              destructive
                ? "bg-[var(--danger)] text-[var(--danger-text)]"
                : "bg-[var(--accent)] text-[var(--accent-text)]"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
