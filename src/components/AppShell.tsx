"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, Moon, Plus, Search, Settings, Sun, X } from "lucide-react";
import { AddEditAppModal } from "@/components/AddEditAppModal";
import { AuthScreen } from "@/components/AuthScreen";
import { LockScreen } from "@/components/LockScreen";
import { ZenithLogo } from "@/components/ZenithLogo";
import { useZenith } from "@/components/ZenithProvider";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import { LOGO_ASSETS, getNextLogoVariant } from "@/lib/logos";

interface NavItem {
  href: "/" | "/search" | "/settings";
  label: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home" },
  { href: "/search", label: "Search" },
  { href: "/settings", label: "Settings" },
];

function NavIcon({ href, active }: { href: NavItem["href"]; active: boolean }) {
  if (href === "/") {
    return (
      <Home
        className="h-5 w-5"
        fill={active ? "currentColor" : "none"}
        strokeWidth={active ? 2 : 1.75}
        aria-hidden="true"
      />
    );
  }
  if (href === "/search") {
    return (
      <Search
        className="h-5 w-5"
        strokeWidth={active ? 2.5 : 1.75}
        aria-hidden="true"
      />
    );
  }
  return (
    <Settings
      className="h-5 w-5"
      fill={active ? "currentColor" : "none"}
      strokeWidth={active ? 2 : 1.75}
      aria-hidden="true"
    />
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    mounted,
    authReady,
    user,
    isLocked,
    settings,
    resolvedTheme,
    toggleTheme,
    toggleLogoVariant,
    openAddModal,
    statusMessage,
    clearStatusMessage,
  } = useZenith();
  const { keyboardOpen } = useVisualViewport();

  const isAuthRoute = pathname === "/login" || pathname === "/register";

  useEffect(() => {
    if (!mounted || !authReady) return;
    if (user && isAuthRoute) {
      router.replace("/");
    }
  }, [mounted, authReady, user, isAuthRoute, router]);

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
    return <AuthScreen initialMode="login" />;
  }

  if (isAuthRoute) {
    return (
      <div className="min-h-dvh w-full flex items-center justify-center bg-[var(--bg)]">
        <ZenithLogo size={44} variant={settings.logoVariant} />
      </div>
    );
  }

  // While locked, only LockScreen is rendered — no header, nav, or app DOM
  if (isLocked) {
    return <LockScreen />;
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg)] text-[var(--text-primary)]">
      {/* Persistent Header */}
      <header className="sticky top-0 z-30 flex h-14 md:h-16 items-center justify-between border-b border-[var(--border)] bg-[var(--bg)]/95 px-4 md:px-6 backdrop-blur-sm">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg py-1 pr-2 text-[var(--text-primary)]"
        >
          <ZenithLogo size={30} variant={settings.logoVariant} />
          <span className="text-[20px] font-semibold tracking-tight">Zenith</span>
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLogoVariant}
            aria-label={`Switch logo and favicon to ${LOGO_ASSETS[getNextLogoVariant(settings.logoVariant)].label}`}
            title={`Switch logo (${LOGO_ASSETS[settings.logoVariant].label})`}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]"
          >
            <ZenithLogo
              size={22}
              variant={getNextLogoVariant(settings.logoVariant)}
            />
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
            onClick={() => openAddModal()}
            aria-label="Add app"
            className="flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-[14px] font-semibold text-[var(--accent-text)] hover:opacity-90"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
            <span className="hidden sm:inline">Add</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Left Sidebar (>= 768px) */}
        <aside
          aria-label="Primary navigation"
          className="hidden md:flex w-56 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg)] p-3"
        >
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold transition-colors ${
                    active
                      ? "bg-[var(--surface)] text-[var(--accent-label)] border border-[var(--border)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <NavIcon href={item.href} active={active} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Area */}
        <main
          className={`flex-1 min-w-0 px-4 py-5 md:px-8 md:py-7 ${
            keyboardOpen ? "pb-6" : "pb-24 md:pb-8"
          }`}
        >
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (< 768px), hidden when virtual keyboard is open */}
      {!keyboardOpen && (
        <nav
          aria-label="Primary navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-sm zenith-tab-bar-height"
        >
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[12px] font-semibold ${
                  active ? "text-[var(--accent-label)]" : "text-[var(--text-secondary)]"
                }`}
              >
                <NavIcon href={item.href} active={active} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      {/* Non-blocking Status Banner (e.g., offline launch message) */}
      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-[14px] text-[var(--text-primary)] shadow-2xl"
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

      <AddEditAppModal />
    </div>
  );
}
