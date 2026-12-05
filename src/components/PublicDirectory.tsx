"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, Moon, Search, SlidersHorizontal, Sun, X } from "lucide-react";
import { AppTileIcon } from "@/components/AppTileIcon";
import { ZenithLogo } from "@/components/ZenithLogo";
import { useZenith } from "@/components/ZenithProvider";
import { filterApps, sortApps, type AppSortMode } from "@/lib/validation";

const SKELETON_COUNT = 8;

const SORT_OPTIONS: Array<{ value: AppSortMode; label: string }> = [
  { value: "default", label: "Default" },
  { value: "latest", label: "Latest" },
  { value: "az", label: "A to Z" },
  { value: "za", label: "Z to A" },
];

export function PublicDirectory() {
  const {
    publicApps,
    publicAppsLoading,
    publicAppearance,
    resolvedTheme,
    toggleTheme,
    launchApp,
    statusMessage,
    clearStatusMessage,
  } = useZenith();

  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState<AppSortMode>("default");
  const [filterOpen, setFilterOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if (e.key === "Escape" && filterOpen) {
        setFilterOpen(false);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === "/" && !isInputFocused) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [filterOpen]);

  const filteredApps = useMemo(() => {
    const matched = filterApps(publicApps, query);
    return sortApps(matched, sortMode);
  }, [publicApps, query, sortMode]);

  const trimmedQuery = query.trim();
  const activeSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sortMode)?.label ?? "Default";

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg)] text-[var(--text-primary)]">
      {/* Public Read-Only Header: Logo/Title + Theme Toggle ONLY */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 px-4 md:px-6 backdrop-blur-sm">
        <div className="mx-auto flex h-14 md:h-16 max-w-6xl items-center justify-between gap-3">
          <Link
            href="/"
            onClick={() => {
              setQuery("");
              setSortMode("default");
            }}
            className="flex items-center gap-2.5 rounded-lg py-1 pr-2 text-[var(--text-primary)] shrink-0"
          >
            <ZenithLogo size={30} variant={publicAppearance.logoVariant} />
            <span className="text-[20px] font-semibold tracking-tight">Zenith</span>
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 min-w-0 px-4 py-6 md:px-8 md:py-8 pb-12">
        <div className="mx-auto w-full max-w-6xl space-y-6">
          {/* Search Bar + Filter Button */}
          <div className="mx-auto flex max-w-2xl items-center gap-2.5">
            <div className="relative flex flex-1 items-center">
              <Search
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search web apps... (/ or Ctrl+K)"
                aria-label="Search web apps"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-3 pl-10 pr-10 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)]"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div ref={filterMenuRef} className="relative shrink-0">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={filterOpen}
                aria-label={
                  sortMode === "default"
                    ? "Filter apps"
                    : `Filter apps: ${activeSortLabel}`
                }
                onClick={() => setFilterOpen((prev) => !prev)}
                className={`inline-flex h-[48px] items-center gap-2 rounded-xl border px-3.5 text-[14px] font-semibold transition-colors ${
                  sortMode !== "default"
                    ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent-label)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <span>{sortMode === "default" ? "Filter" : activeSortLabel}</span>
              </button>

              {filterOpen && (
                <div
                  role="menu"
                  aria-label="Sort apps"
                  className="absolute right-0 top-[54px] z-30 w-44 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-2xl"
                >
                  {SORT_OPTIONS.map((option) => {
                    const selected = sortMode === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => {
                          setSortMode(option.value);
                          setFilterOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[14px] transition-colors ${
                          selected
                            ? "bg-[var(--bg)] font-semibold text-[var(--accent-label)]"
                            : "text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        }`}
                      >
                        <span>{option.label}</span>
                        {selected && <Check className="h-4 w-4" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Read-Only Clickable App Grid */}
          {publicAppsLoading ? (
            <section aria-label="Loading apps" aria-busy="true">
              <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4">
                {Array.from({ length: SKELETON_COUNT }).map((_, i) => (
                  <div key={i} className="flex flex-col items-center gap-2">
                    <div className="aspect-square w-full animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
                    <div className="h-3 w-12 animate-pulse rounded bg-[var(--surface)]" />
                  </div>
                ))}
              </div>
            </section>
          ) : publicApps.length === 0 ? (
            <section className="flex min-h-[45dvh] flex-col items-center justify-center text-center px-4">
              <h1 className="text-[20px] font-semibold text-[var(--text-primary)]">
                No apps published yet
              </h1>
              <p className="mt-2 max-w-sm text-[14px] text-[var(--text-secondary)]">
                Apps added by the administrator will appear here automatically.
              </p>
            </section>
          ) : filteredApps.length === 0 ? (
            <section className="flex min-h-[35dvh] flex-col items-center justify-center text-center px-4">
              <h1 className="text-[20px] font-semibold text-[var(--text-primary)]">
                No results for &ldquo;{trimmedQuery}&rdquo;
              </h1>
              <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                Try a different app name or domain.
              </p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                Clear search
              </button>
            </section>
          ) : (
            <section aria-label="Web app directory">
              <h1 className="sr-only">Zenith Web App Directory</h1>
              <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4">
                {filteredApps.map((app) => (
                  <div key={app.id} className="flex flex-col items-center gap-2 select-none">
                    <button
                      type="button"
                      aria-label={app.name}
                      onClick={() => launchApp(app)}
                      className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface-hover)]"
                    >
                      <AppTileIcon
                        app={app}
                        allowThirdPartyFallback={publicAppearance.useThirdPartyFavicons}
                      />
                    </button>
                    <span className="w-full truncate text-center text-[12px] leading-normal text-[var(--text-primary)]">
                      {app.name}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-[14px] text-[var(--text-primary)] shadow-2xl"
        >
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={clearStatusMessage}
            aria-label="Dismiss notice"
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
