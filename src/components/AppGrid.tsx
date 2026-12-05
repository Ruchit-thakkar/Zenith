"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, GripVertical, MoreHorizontal } from "lucide-react";
import { AppContextMenu } from "@/components/AppContextMenu";
import { AppTileIcon } from "@/components/AppTileIcon";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useZenith } from "@/components/ZenithProvider";
import { useLongPress } from "@/hooks/useLongPress";
import type { AppRecord } from "@/types/zenith";

interface AppGridProps {
  apps: AppRecord[];
  allowReorder?: boolean;
}

interface TileProps {
  app: AppRecord;
  index: number;
  total: number;
  reorderMode: boolean;
  isDragging: boolean;
  isDropTarget: boolean;
  allowThirdPartyFallback: boolean;
  onLaunch: (app: AppRecord) => void;
  onOpenMenu: (app: AppRecord, anchor: { x: number; y: number }) => void;
  onDragStart: (index: number, e: React.PointerEvent<HTMLDivElement>) => void;
  onKeyboardMove: (index: number, direction: -1 | 1) => void;
}

function AppTile({
  app,
  index,
  total,
  reorderMode,
  isDragging,
  isDropTarget,
  allowThirdPartyFallback,
  onLaunch,
  onOpenMenu,
  onDragStart,
  onKeyboardMove,
}: TileProps) {
  const tileRef = useRef<HTMLDivElement | null>(null);

  const openMenuAtElement = useCallback(
    (el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      onOpenMenu(app, { x: rect.left + rect.width / 2, y: rect.bottom + 4 });
    },
    [app, onOpenMenu]
  );

  const { handlers: longPressHandlers, consumeSuppressedClick } = useLongPress({
    delayMs: 500,
    disabled: reorderMode,
    onLongPress: openMenuAtElement,
  });

  const handleClick = () => {
    if (reorderMode) return;
    if (consumeSuppressedClick()) return;
    onLaunch(app);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (reorderMode) return;
    e.preventDefault();
    onOpenMenu(app, { x: e.clientX, y: e.clientY });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (reorderMode) {
      if (e.key === "ArrowLeft" && index > 0) {
        e.preventDefault();
        onKeyboardMove(index, -1);
      } else if (e.key === "ArrowRight" && index < total - 1) {
        e.preventDefault();
        onKeyboardMove(index, 1);
      }
      return;
    }

    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      openMenuAtElement(e.currentTarget);
    }
  };

  return (
    <div
      ref={tileRef}
      data-app-index={index}
      onPointerDown={reorderMode ? (e) => onDragStart(index, e) : undefined}
      className={`group relative flex flex-col items-center gap-2 select-none ${
        reorderMode ? "touch-none cursor-grab active:cursor-grabbing" : ""
      } ${isDragging ? "opacity-45 scale-95" : ""} ${
        isDropTarget ? "ring-2 ring-[var(--accent)] rounded-2xl" : ""
      }`}
    >
      <div className="relative w-full aspect-square">
        <button
          type="button"
          aria-label={
            reorderMode
              ? `${app.name}, position ${index + 1} of ${total}. Use arrow keys or drag to reorder.`
              : app.name
          }
          onClick={handleClick}
          onContextMenu={handleContextMenu}
          onKeyDown={handleKeyDown}
          {...(reorderMode ? {} : longPressHandlers)}
          className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface-hover)]"
        >
          <AppTileIcon
            app={app}
            allowThirdPartyFallback={allowThirdPartyFallback}
          />
        </button>

        {/* Visible drag handle in reorder mode */}
        {reorderMode && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-[var(--bg)]/90 border border-[var(--border)] text-[var(--accent-label)]"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </div>
        )}

        {/* Accessible "more" button shown on hover or keyboard focus */}
        {!reorderMode && (
          <button
            type="button"
            aria-label={`More actions for ${app.name}`}
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              onOpenMenu(app, { x: rect.right, y: rect.bottom + 4 });
            }}
            className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)]/90 text-[var(--text-secondary)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 hover:text-[var(--text-primary)]"
          >
            <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <span className="w-full truncate text-center text-[12px] leading-normal text-[var(--text-primary)]">
        {app.name}
      </span>

      {reorderMode && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={`Move ${app.name} left`}
            disabled={index === 0}
            onClick={(e) => {
              e.stopPropagation();
              onKeyboardMove(index, -1);
            }}
            className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] disabled:opacity-30"
          >
            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Move ${app.name} right`}
            disabled={index === total - 1}
            onClick={(e) => {
              e.stopPropagation();
              onKeyboardMove(index, 1);
            }}
            className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] disabled:opacity-30"
          >
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export function AppGrid({ apps, allowReorder = true }: AppGridProps) {
  const {
    settings,
    launchApp,
    openEditModal,
    moveLeft,
    moveRight,
    moveToTop,
    reorderApps,
    removeApp,
  } = useZenith();

  const [menuState, setMenuState] = useState<{
    app: AppRecord;
    position: { x: number; y: number };
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppRecord | null>(null);
  const [reorderMode, setReorderMode] = useState(false);

  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const dragFromRef = useRef<number | null>(null);
  const dragOverRef = useRef<number | null>(null);

  const handleOpenMenu = useCallback(
    (app: AppRecord, position: { x: number; y: number }) => {
      setMenuState({ app, position });
    },
    []
  );

  const handleDragStart = useCallback(
    (index: number, e: React.PointerEvent<HTMLDivElement>) => {
      if (!reorderMode) return;
      if ((e.target as HTMLElement).closest("button[aria-label^='Move ']")) return;
      e.preventDefault();
      dragFromRef.current = index;
      dragOverRef.current = index;
      setDragFromIdx(index);
      setDragOverIdx(index);
    },
    [reorderMode]
  );

  useEffect(() => {
    if (!reorderMode || dragFromIdx === null) return;

    const handlePointerMove = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const tile = el?.closest<HTMLElement>("[data-app-index]");
      if (!tile) return;
      const idx = Number(tile.dataset.appIndex);
      if (!Number.isNaN(idx) && idx !== dragOverRef.current) {
        dragOverRef.current = idx;
        setDragOverIdx(idx);
      }
    };

    const handlePointerUp = () => {
      const from = dragFromRef.current;
      const to = dragOverRef.current;
      dragFromRef.current = null;
      dragOverRef.current = null;
      setDragFromIdx(null);
      setDragOverIdx(null);
      if (from !== null && to !== null && from !== to) {
        void reorderApps(from, to);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [reorderMode, dragFromIdx, reorderApps]);

  const handleKeyboardMove = useCallback(
    (index: number, direction: -1 | 1) => {
      const target = index + direction;
      if (target < 0 || target >= apps.length) return;
      void reorderApps(index, target);
    },
    [apps.length, reorderApps]
  );

  const menuAppIndex = menuState
    ? apps.findIndex((a) => a.id === menuState.app.id)
    : -1;

  return (
    <div>
      {reorderMode && allowReorder && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-[var(--accent)] bg-[var(--surface)] px-4 py-2.5">
          <p className="text-[14px] text-[var(--text-primary)]">
            Drag tiles or use arrows to reorder
          </p>
          <button
            type="button"
            onClick={() => setReorderMode(false)}
            className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-[14px] font-semibold text-[var(--accent-text)]"
          >
            Done
          </button>
        </div>
      )}

      <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4">
        {apps.map((app, index) => (
          <AppTile
            key={app.id}
            app={app}
            index={index}
            total={apps.length}
            reorderMode={reorderMode && allowReorder}
            isDragging={dragFromIdx === index}
            isDropTarget={
              dragFromIdx !== null && dragOverIdx === index && dragFromIdx !== index
            }
            allowThirdPartyFallback={settings.useThirdPartyFavicons}
            onLaunch={launchApp}
            onOpenMenu={handleOpenMenu}
            onDragStart={handleDragStart}
            onKeyboardMove={handleKeyboardMove}
          />
        ))}
      </div>

      {menuState && (
        <AppContextMenu
          app={menuState.app}
          position={menuState.position}
          isFirst={menuAppIndex <= 0}
          isLast={menuAppIndex === -1 || menuAppIndex >= apps.length - 1}
          onClose={() => setMenuState(null)}
          onEdit={(app) => openEditModal(app)}
          onMoveLeft={(id) => void moveLeft(id)}
          onMoveRight={(id) => void moveRight(id)}
          onMoveToTop={(id) => void moveToTop(id)}
          onStartReorder={() => {
            if (allowReorder) setReorderMode(true);
          }}
          onDelete={(app) => setDeleteTarget(app)}
        />
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete app"
        description={
          deleteTarget
            ? `Delete ${deleteTarget.name}? This can't be undone.`
            : ""
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await removeApp(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
