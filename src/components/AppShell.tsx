"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Moon, Plus, Search, Settings, Sun, X } from "lucide-react";
import { AddEditAppModal } from "@/components/AddEditAppModal";
import { AuthScreen } from "@/components/AuthScreen";
import { LockScreen } from "@/components/LockScreen";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { ZenithLogo } from "@/components/ZenithLogo";
import { useZenith } from "@/components/ZenithProvider";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    mounted,
    authReady,
    authError,
    user,
    isLocked,
    settings,
    resolvedTheme,
    toggleTheme,
    searchQuery,
    setSearchQuery,
    openSettings,
    openAddModal,
    statusMessage,
    clearStatusMessage,
  } = useZenith();

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const isAuthRoute = pathname === "/login" || pathname === "/register";

  useEffect(() => {
    if (!mounted || !authReady) return;
    if (user && isAuthRoute) {
      router.replace("/");
    }
  }, [mounted, authReady, user, isAuthRoute, router]);

  // Global "/" or "Ctrl+K" / "Cmd+K" keyboard shortcut to focus inline Search bar
  useEffect(() => {
    if (!mounted || !authReady || !user || isLocked) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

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

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mounted, authReady, user, isLocked]);

  // Neutral shell before client hydration & Firebase auth check finish
  if (!mounted || !authReady) {
    return (
      <div className="min-h-dvh w-full flex items-center justify-center bg-[var(--bg)]">
        <ZenithLogo size={44} />
      </div>
    );
  }

  // Unauthenticated users are gated to Login / Register
  if (!user) {
    if (isAuthRoute) {
      return <>{children}</>;
    }
    return <AuthScreen initialMode="login" initialError={authError} />;
  }

  if (isAuthRoute) {
    return (
      <div className="min-h-dvh w-full flex items-center justify-center bg-[var(--bg)]">
        <ZenithLogo size={44} variant={settings.logoVariant} />
      </div>
    );
  }

  // While locked, only LockScreen is rendered — no header, search, or app DOM
  if (isLocked) {
    return <LockScreen />;
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg)] text-[var(--text-primary)]">
      {/* Unified Single-Workspace Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 px-4 py-2.5 md:px-6 md:py-0 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap md:flex-nowrap items-center justify-between gap-3 md:h-16">
          {/* Left: Logo & Wordmark */}
          <Link
            href="/"
            onClick={() => setSearchQuery("")}
            className="flex items-center gap-2.5 rounded-lg py-1 pr-2 text-[var(--text-primary)] shrink-0"
          >
            <ZenithLogo size={30} variant={settings.logoVariant} />
            <span className="text-[20px] font-semibold tracking-tight">Zenith</span>
          </Link>

          {/* Center / Inline: Live Search Bar */}
          <div className="order-3 md:order-2 w-full md:flex-1 md:max-w-md">
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search apps... (/ or Ctrl+K)"
                aria-label="Search saved web apps"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-9 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)]"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Right: Add App (+), Theme Toggle, Settings Gear */}
          <div className="order-2 md:order-3 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openAddModal()}
              aria-label="Add app"
              className="flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-[14px] font-semibold text-[var(--accent-text)] hover:opacity-90"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
              <span className="hidden sm:inline">Add</span>
            </button>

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

            <button
              type="button"
              onClick={openSettings}
              aria-label="Open settings"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Full-Width Canvas */}
      <main className="flex-1 min-w-0 px-4 py-6 md:px-8 md:py-8 pb-10">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>

      {/* Non-blocking Status Banner (e.g., offline launch message) */}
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

      <SettingsDrawer />
      <AddEditAppModal />
    </div>
  );
}
