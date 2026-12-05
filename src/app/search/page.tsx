"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search as SearchIcon, X } from "lucide-react";
import { AppGrid } from "@/components/AppGrid";
import { useZenith } from "@/components/ZenithProvider";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import { filterApps } from "@/lib/validation";

export default function SearchPage() {
  const { apps, appsLoading, openAddModal } = useZenith();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { keyboardOpen } = useVisualViewport();

  // Auto-focus only on desktop to avoid popping the mobile keyboard unexpectedly
  useEffect(() => {
    if (typeof window === "undefined") return;
    const isDesktop =
      window.innerWidth >= 768 &&
      !(window.matchMedia?.("(pointer: coarse)").matches ?? false);
    if (isDesktop) {
      inputRef.current?.focus();
    }
  }, []);

  const filtered = useMemo(() => filterApps(apps, query), [apps, query]);
  const trimmedQuery = query.trim();

  return (
    <section aria-label="Search apps" className="space-y-6">
      <h1 className="sr-only">Search</h1>

      <div
        className={`sticky top-16 md:top-20 z-20 bg-[var(--bg)] py-1 ${
          keyboardOpen ? "pb-2" : ""
        }`}
      >
        <div className="relative flex items-center">
          <SearchIcon
            className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-secondary)]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={(e) => {
              e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" });
            }}
            placeholder="Search apps by name or domain..."
            aria-label="Search apps by name or domain"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-3 pl-10 pr-10 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2.5 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {appsLoading ? (
        <p className="text-[14px] text-[var(--text-secondary)]">Loading apps...</p>
      ) : filtered.length > 0 ? (
        <AppGrid apps={filtered} allowReorder={false} />
      ) : trimmedQuery.length > 0 ? (
        <div className="flex min-h-[35dvh] flex-col items-center justify-center text-center px-4">
          <p className="text-[16px] font-semibold text-[var(--text-primary)]">
            No results for &ldquo;{trimmedQuery}&rdquo;
          </p>
          <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
            You can add this as a new app to your launcher.
          </p>
          <button
            type="button"
            onClick={() => openAddModal(trimmedQuery)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-[14px] font-semibold text-[var(--accent-text)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
            <span>Add &ldquo;{trimmedQuery}&rdquo;</span>
          </button>
        </div>
      ) : (
        <div className="flex min-h-[35dvh] flex-col items-center justify-center text-center px-4">
          <p className="text-[16px] font-semibold text-[var(--text-primary)]">No apps yet</p>
          <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
            Add an app to start searching your launcher.
          </p>
        </div>
      )}
    </section>
  );
}
