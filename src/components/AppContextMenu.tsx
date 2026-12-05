"use client";

import React, { useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, ArrowUpToLine, GripHorizontal, Pencil, Trash2 } from "lucide-react";
import type { AppRecord } from "@/types/zenith";

interface AppContextMenuProps {
  app: AppRecord;
  position: { x: number; y: number };
  isFirst: boolean;
  isLast: boolean;
  onClose: () => void;
  onEdit: (app: AppRecord) => void;
  onMoveLeft: (id: string) => void;
  onMoveRight: (id: string) => void;
  onMoveToTop: (id: string) => void;
  onStartReorder: () => void;
  onDelete: (app: AppRecord) => void;
}

export function AppContextMenu({
  app,
  position,
  isFirst,
  isLast,
  onClose,
  onEdit,
  onMoveLeft,
  onMoveRight,
  onMoveToTop,
  onStartReorder,
  onDelete,
}: AppContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const firstEnabled = menuRef.current?.querySelector<HTMLButtonElement>(
      '[role="menuitem"]:not([disabled])'
    );
    firstEnabled?.focus();

    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (!menuRef.current) return;
      const items = Array.from(
        menuRef.current.querySelectorAll<HTMLButtonElement>(
          '[role="menuitem"]:not([disabled])'
        )
      );
      if (items.length === 0) return;
      const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next = items[(currentIdx + 1) % items.length];
        next?.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prev = items[(currentIdx - 1 + items.length) % items.length];
        prev?.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === "End") {
        e.preventDefault();
        items[items.length - 1]?.focus();
      } else if (e.key === "Tab") {
        onClose();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  // Clamp menu within viewport
  const menuWidth = 220;
  const menuHeight = 268;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const left = Math.max(12, Math.min(position.x, vw - menuWidth - 12));
  const top = Math.max(12, Math.min(position.y, vh - menuHeight - 12));

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${app.name}`}
      style={{ left: `${left}px`, top: `${top}px` }}
      className="fixed z-50 w-[220px] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-2xl"
    >
      <div className="px-2.5 py-1.5 text-[12px] font-semibold text-[var(--text-secondary)] truncate border-b border-[var(--border)] mb-1">
        {app.name}
      </div>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onEdit(app);
          onClose();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[14px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
      >
        <Pencil className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        <span>Edit</span>
      </button>

      <button
        type="button"
        role="menuitem"
        disabled={isFirst}
        onClick={() => {
          onMoveLeft(app.id);
          onClose();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[14px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:pointer-events-none"
      >
        <ArrowLeft className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        <span>Move Left</span>
      </button>

      <button
        type="button"
        role="menuitem"
        disabled={isLast}
        onClick={() => {
          onMoveRight(app.id);
          onClose();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[14px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:pointer-events-none"
      >
        <ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        <span>Move Right</span>
      </button>

      <button
        type="button"
        role="menuitem"
        disabled={isFirst}
        onClick={() => {
          onMoveToTop(app.id);
          onClose();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[14px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40 disabled:pointer-events-none"
      >
        <ArrowUpToLine className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        <span>Move to Top</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onStartReorder();
          onClose();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[14px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
      >
        <GripHorizontal className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        <span>Reorder mode</span>
      </button>

      <div className="my-1 border-t border-[var(--border)]" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDelete(app);
          onClose();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[14px] font-semibold text-[var(--danger)] hover:bg-[var(--surface-hover)]"
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        <span>Delete</span>
      </button>
    </div>
  );
}
