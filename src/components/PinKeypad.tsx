"use client";

import React, { useEffect } from "react";
import { Delete } from "lucide-react";

interface PinKeypadProps {
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
  onComplete: (pin: string) => void;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "backspace"] as const;

export function PinKeypad({
  value,
  disabled = false,
  onChange,
  onComplete,
}: PinKeypadProps) {
  const pushDigit = (digit: string) => {
    if (disabled || value.length >= 4) return;
    const next = value + digit;
    onChange(next);
    if (next.length === 4) {
      onComplete(next);
    }
  };

  const popDigit = () => {
    if (disabled || value.length === 0) return;
    onChange(value.slice(0, -1));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabled) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        if (value.length < 4) {
          const next = value + e.key;
          onChange(next);
          if (next.length === 4) onComplete(next);
        }
      } else if (e.key === "Backspace") {
        e.preventDefault();
        if (value.length > 0) onChange(value.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [disabled, value, onChange, onComplete]);

  return (
    <div className="flex flex-col items-center gap-5">
      {/* PIN indicator dots */}
      <div
        className="flex items-center gap-4"
        role="status"
        aria-label={`${value.length} of 4 digits entered`}
      >
        {[0, 1, 2, 3].map((idx) => {
          const filled = idx < value.length;
          return (
            <span
              key={idx}
              className={`h-3.5 w-3.5 rounded-full border transition-colors ${
                filled
                  ? "border-[var(--accent)] bg-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--surface)]"
              }`}
            />
          );
        })}
      </div>

      {/* Numeric keypad */}
      <div className="grid grid-cols-3 gap-3" role="group" aria-label="PIN keypad">
        {KEYS.map((key, idx) => {
          if (key === "") {
            return <div key={`empty-${idx}`} className="h-14 w-16" aria-hidden="true" />;
          }
          if (key === "backspace") {
            return (
              <button
                key="backspace"
                type="button"
                disabled={disabled || value.length === 0}
                onClick={popDigit}
                aria-label="Delete digit"
                className="flex h-14 w-16 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
              >
                <Delete className="h-5 w-5" aria-hidden="true" />
              </button>
            );
          }
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => pushDigit(key)}
              className="flex h-14 w-16 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[20px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] active:border-[var(--accent)] disabled:opacity-40"
            >
              {key}
            </button>
          );
        })}
      </div>
    </div>
  );
}
