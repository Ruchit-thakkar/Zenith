"use client";

import React, { useMemo } from "react";
import { Plus } from "lucide-react";
import { AppGrid } from "@/components/AppGrid";
import { useZenith } from "@/components/ZenithProvider";
import { filterApps } from "@/lib/validation";

const SKELETON_COUNT = 8;

export default function HomePage() {
  const { apps, appsLoading, searchQuery, setSearchQuery, openAddModal } = useZenith();

  const filteredApps = useMemo(
    () => filterApps(apps, searchQuery),
    [apps, searchQuery]
  );
  const trimmedQuery = searchQuery.trim();
  const isFiltering = trimmedQuery.length > 0;

  if (appsLoading) {
    return (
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
    );
  }

  if (apps.length === 0) {
    return (
      <section className="flex min-h-[55dvh] flex-col items-center justify-center text-center px-4">
        <h1 className="text-[20px] font-semibold text-[var(--text-primary)]">
          No apps yet
        </h1>
        <p className="mt-2 max-w-sm text-[14px] text-[var(--text-secondary)]">
          Add the web tools and links you open most to build your home grid.
        </p>
        <button
          type="button"
          onClick={() => openAddModal()}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-[14px] font-semibold text-[var(--accent-text)] hover:opacity-90"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
          <span>Add app</span>
        </button>
      </section>
    );
  }

  if (isFiltering && filteredApps.length === 0) {
    return (
      <section className="flex min-h-[45dvh] flex-col items-center justify-center text-center px-4">
        <h1 className="text-[20px] font-semibold text-[var(--text-primary)]">
          No results for &ldquo;{trimmedQuery}&rdquo;
        </h1>
        <p className="mt-2 max-w-sm text-[14px] text-[var(--text-secondary)]">
          No saved apps match your search. Add it as a new app or clear the filter.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => openAddModal(trimmedQuery)}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-[14px] font-semibold text-[var(--accent-text)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
            <span>Add &ldquo;{trimmedQuery}&rdquo;</span>
          </button>
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            Clear search
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Saved web apps">
      <h1 className="sr-only">Zenith Launcher</h1>
      <AppGrid apps={filteredApps} allowReorder={!isFiltering} />
    </section>
  );
}
