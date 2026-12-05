"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  ExternalLink,
  Home,
  LogOut,
  Moon,
  Plus,
  Search,
  Settings,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from "lucide-react";
import { AddEditAppModal } from "@/components/AddEditAppModal";
import { AppGrid } from "@/components/AppGrid";
import { BackupEmailSection } from "@/components/BackupEmailSection";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { LockScreen } from "@/components/LockScreen";
import { SecuritySettingsSection } from "@/components/SecuritySettingsSection";
import {
  subscribeInstallPrompt,
  triggerPwaInstall,
} from "@/components/ServiceWorkerManager";
import { ZenithLogo } from "@/components/ZenithLogo";
import { useZenith } from "@/components/ZenithProvider";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import { LOGO_ASSETS, getNextLogoVariant } from "@/lib/logos";
import { buildExportPayload } from "@/lib/storage";
import { filterApps, validateImportPayload } from "@/lib/validation";
import type {
  LogoVariant,
  OpenMode,
  ThemePreference,
  ZenithExportPayload,
} from "@/types/zenith";

type AdminTab = "home" | "search" | "settings";

const SKELETON_COUNT = 8;

const NAV_ITEMS: Array<{ id: AdminTab; label: string }> = [
  { id: "home", label: "Home" },
  { id: "search", label: "Search" },
  { id: "settings", label: "Settings" },
];

function TabIcon({ id, active }: { id: AdminTab; active: boolean }) {
  if (id === "home") {
    return (
      <Home
        className="h-5 w-5"
        fill={active ? "currentColor" : "none"}
        strokeWidth={active ? 2 : 1.75}
        aria-hidden="true"
      />
    );
  }
  if (id === "search") {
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

export function AdminDashboard() {
  const router = useRouter();
  const {
    mounted,
    authReady,
    user,
    logout,
    isLocked,
    apps,
    appsLoading,
    settings,
    resolvedTheme,
    setTheme,
    toggleTheme,
    setLogoVariant,
    toggleLogoVariant,
    updateSettings,
    importBackup,
    wipeAllData,
    openAddModal,
    statusMessage,
    clearStatusMessage,
  } = useZenith();

  const { keyboardOpen } = useVisualViewport();
  const [activeTab, setActiveTab] = useState<AdminTab>("home");
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingImport, setPendingImport] = useState<ZenithExportPayload | null>(null);
  const [dataMessage, setDataMessage] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);
  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [installAvailable, setInstallAvailable] = useState(false);

  // Route protection: redirect unauthenticated visitors to /admin/login
  useEffect(() => {
    if (!mounted || !authReady) return;
    if (!user) {
      router.replace("/admin/login");
    }
  }, [mounted, authReady, user, router]);

  useEffect(() => {
    return subscribeInstallPrompt(setInstallAvailable);
  }, []);

  // Desktop-only auto-focus when opening Search tab
  useEffect(() => {
    if (activeTab !== "search" || typeof window === "undefined") return;
    const isDesktop =
      window.innerWidth >= 768 &&
      !(window.matchMedia?.("(pointer: coarse)").matches ?? false);
    if (isDesktop) {
      searchInputRef.current?.focus();
    }
  }, [activeTab]);

  const filteredApps = useMemo(
    () => filterApps(apps, searchQuery),
    [apps, searchQuery]
  );

  // While checking auth or redirecting unauthenticated visitors, render neutral canvas only
  if (!mounted || !authReady || !user) {
    return (
      <div className="min-h-dvh w-full flex items-center justify-center bg-[var(--bg)]">
        <ZenithLogo size={44} />
      </div>
    );
  }

  // Enforce secondary App Security lock before exposing dashboard DOM
  if (isLocked) {
    return <LockScreen />;
  }

  const handleExport = () => {
    setDataMessage(null);
    try {
      const payload = buildExportPayload(apps, settings);
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const dateStr = new Date().toISOString().slice(0, 10);
      a.download = `zenith-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDataMessage({
        type: "info",
        text: `Exported ${payload.apps.length} ${payload.apps.length === 1 ? "app" : "apps"}.`,
      });
    } catch {
      setDataMessage({ type: "error", text: "Failed to export data." });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setDataMessage(null);
    setPendingImport(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const validation = validateImportPayload(parsed);
      if (!validation.valid || !validation.payload) {
        setDataMessage({
          type: "error",
          text: validation.error ?? "Invalid backup file.",
        });
        return;
      }
      setPendingImport(validation.payload);
    } catch {
      setDataMessage({
        type: "error",
        text: "Could not parse file as valid JSON.",
      });
    }
  };

  const executeImport = async (mode: "replace" | "merge") => {
    if (!pendingImport) return;
    try {
      const res = await importBackup(pendingImport, mode);
      setPendingImport(null);
      setDataMessage({
        type: "info",
        text:
          mode === "replace"
            ? `Replaced launcher with ${res.addedCount} apps.`
            : `Merged ${res.addedCount} new apps (${res.skippedCount} duplicate or invalid skipped).`,
      });
    } catch {
      setDataMessage({ type: "error", text: "Import failed." });
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      router.replace("/admin/login");
    } finally {
      setLoggingOut(false);
    }
  };

  const trimmedQuery = searchQuery.trim();

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg)] text-[var(--text-primary)]">
      {/* Admin Header */}
      <header className="sticky top-0 z-30 flex h-14 md:h-16 items-center justify-between border-b border-[var(--border)] bg-[var(--bg)]/95 px-4 md:px-6 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveTab("home")}
            className="flex items-center gap-2.5 rounded-lg py-1 pr-2 text-[var(--text-primary)]"
          >
            <ZenithLogo size={30} variant={settings.logoVariant} />
            <span className="text-[20px] font-semibold tracking-tight">Zenith</span>
          </button>
          <Link
            href="/"
            className="hidden sm:inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Public view
          </Link>
        </div>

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
          aria-label="Admin navigation"
          className="hidden md:flex w-56 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg)] p-3"
        >
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[14px] font-semibold transition-colors ${
                    active
                      ? "bg-[var(--surface)] text-[var(--accent-label)] border border-[var(--border)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <TabIcon id={item.id} active={active} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Admin Content */}
        <main
          className={`flex-1 min-w-0 px-4 py-5 md:px-8 md:py-7 ${
            keyboardOpen ? "pb-6" : "pb-24 md:pb-8"
          }`}
        >
          <div className="mx-auto w-full max-w-6xl">
            {activeTab === "home" && (
              <section aria-label="Manage saved web apps">
                <h1 className="sr-only">Admin Dashboard Home</h1>
                {appsLoading ? (
                  <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-4" aria-busy="true">
                    {Array.from({ length: SKELETON_COUNT }).map((_, i) => (
                      <div key={i} className="flex flex-col items-center gap-2">
                        <div className="aspect-square w-full animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
                        <div className="h-3 w-12 animate-pulse rounded bg-[var(--surface)]" />
                      </div>
                    ))}
                  </div>
                ) : apps.length === 0 ? (
                  <div className="flex min-h-[55dvh] flex-col items-center justify-center text-center px-4">
                    <h2 className="text-[20px] font-semibold text-[var(--text-primary)]">
                      No apps yet
                    </h2>
                    <p className="mt-2 max-w-sm text-[14px] text-[var(--text-secondary)]">
                      Add web tools and links to publish them to the Zenith directory.
                    </p>
                    <button
                      type="button"
                      onClick={() => openAddModal()}
                      className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-[14px] font-semibold text-[var(--accent-text)] hover:opacity-90"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                      <span>Add app</span>
                    </button>
                  </div>
                ) : (
                  <AppGrid apps={apps} allowReorder />
                )}
              </section>
            )}

            {activeTab === "search" && (
              <section aria-label="Search apps" className="space-y-6">
                <h1 className="sr-only">Search</h1>
                <div className={`sticky top-16 md:top-20 z-20 bg-[var(--bg)] py-1 ${keyboardOpen ? "pb-2" : ""}`}>
                  <div className="relative flex items-center">
                    <Search
                      className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onFocus={(e) =>
                        e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" })
                      }
                      placeholder="Search apps by name or domain..."
                      aria-label="Search apps by name or domain"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-3 pl-10 pr-10 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
                    />
                    {searchQuery.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          searchInputRef.current?.focus();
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
                ) : filteredApps.length > 0 ? (
                  <AppGrid apps={filteredApps} allowReorder={false} />
                ) : trimmedQuery.length > 0 ? (
                  <div className="flex min-h-[35dvh] flex-col items-center justify-center text-center px-4">
                    <p className="text-[16px] font-semibold text-[var(--text-primary)]">
                      No results for &ldquo;{trimmedQuery}&rdquo;
                    </p>
                    <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
                      You can add this as a new app to your directory.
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
                      Add an app to start searching your directory.
                    </p>
                  </div>
                )}
              </section>
            )}

            {activeTab === "settings" && (
              <div className="space-y-6 max-w-2xl">
                <h1 className="text-[28px] font-semibold tracking-tight text-[var(--text-primary)]">
                  Settings
                </h1>

                {/* Account */}
                <section
                  aria-labelledby="settings-account-heading"
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--accent-label)]">
                        <UserIcon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h2
                          id="settings-account-heading"
                          className="text-[16px] font-semibold text-[var(--text-primary)]"
                        >
                          Admin Account
                        </h2>
                        <p className="text-[14px] text-[var(--text-secondary)] truncate">
                          {user?.email ?? user?.displayName ?? "Signed in"}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={loggingOut}
                      onClick={() => void handleLogout()}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-[14px] font-semibold text-[var(--danger)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      <span>{loggingOut ? "Signing out..." : "Logout"}</span>
                    </button>
                  </div>
                </section>

                {/* Backup Email */}
                <BackupEmailSection />

                {/* Appearance & Logo */}
                <section
                  aria-labelledby="settings-appearance-heading"
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
                >
                  <h2
                    id="settings-appearance-heading"
                    className="text-[16px] font-semibold text-[var(--text-primary)]"
                  >
                    Appearance
                  </h2>
                  <div
                    className="grid grid-cols-3 gap-2"
                    role="radiogroup"
                    aria-label="Theme preference"
                  >
                    {(["system", "dark", "light"] as ThemePreference[]).map((option) => {
                      const active = settings.theme === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setTheme(option)}
                          className={`rounded-xl border px-3 py-2.5 text-[14px] font-semibold capitalize transition-colors ${
                            active
                              ? "border-[var(--accent)] bg-[var(--bg)] text-[var(--text-primary)]"
                              : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-[var(--border)]">
                    <h3 className="text-[14px] font-semibold text-[var(--text-primary)] mb-1">
                      Logo &amp; Favicon
                    </h3>
                    <p className="text-[12px] text-[var(--text-secondary)] mb-3">
                      Choose which black-hole emblem is shown across Zenith and the PWA icon.
                    </p>
                    <div
                      className="grid grid-cols-2 gap-3"
                      role="radiogroup"
                      aria-label="Logo and favicon style"
                    >
                      {(["vector", "cosmic"] as LogoVariant[]).map((variant) => {
                        const active = settings.logoVariant === variant;
                        const asset = LOGO_ASSETS[variant];
                        return (
                          <button
                            key={variant}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setLogoVariant(variant)}
                            className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                              active
                                ? "border-[var(--accent)] bg-[var(--bg)]"
                                : "border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface-hover)]"
                            }`}
                          >
                            <ZenithLogo size={40} variant={variant} />
                            <div className="min-w-0">
                              <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                                {asset.label}
                              </div>
                              <div className="text-[12px] text-[var(--text-secondary)] truncate">
                                {asset.description}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* Opening & Icons */}
                <section
                  aria-labelledby="settings-opening-heading"
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
                >
                  <div>
                    <h2
                      id="settings-opening-heading"
                      className="text-[16px] font-semibold text-[var(--text-primary)]"
                    >
                      Opening &amp; Icons
                    </h2>
                    <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
                      Default open mode when adding a new app.
                    </p>
                  </div>
                  <div
                    className="grid grid-cols-2 gap-2"
                    role="radiogroup"
                    aria-label="Default open mode"
                  >
                    {(
                      [
                        { value: "new-tab", label: "New tab" },
                        { value: "standalone", label: "Standalone window" },
                      ] as Array<{ value: OpenMode; label: string }>
                    ).map((opt) => {
                      const active = settings.defaultOpenMode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => updateSettings({ defaultOpenMode: opt.value })}
                          className={`rounded-xl border px-3 py-2.5 text-[14px] font-semibold transition-colors ${
                            active
                              ? "border-[var(--accent)] bg-[var(--bg)] text-[var(--text-primary)]"
                              : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-[var(--border)] flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                        High-res favicon fallback
                      </h3>
                      <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                        Uses Google&apos;s s2/favicons when a site blocks direct icon reads.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.useThirdPartyFavicons}
                      aria-label="Use third-party favicon service"
                      onClick={() =>
                        updateSettings({
                          useThirdPartyFavicons: !settings.useThirdPartyFavicons,
                        })
                      }
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                        settings.useThirdPartyFavicons
                          ? "border-[var(--accent)] bg-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--bg)]"
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                          settings.useThirdPartyFavicons
                            ? "translate-x-6 bg-[var(--accent-text)]"
                            : "translate-x-1 bg-[var(--text-secondary)]"
                        }`}
                      />
                    </button>
                  </div>
                </section>

                {/* App Security */}
                <SecuritySettingsSection />

                {/* Data */}
                <section
                  aria-labelledby="settings-data-heading"
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
                >
                  <div>
                    <h2
                      id="settings-data-heading"
                      className="text-[16px] font-semibold text-[var(--text-primary)]"
                    >
                      Data
                    </h2>
                    <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
                      Synced with Firebase Firestore. Export JSON backups or import saved apps.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={handleExport}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-[14px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      <Download className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                      <span>Export JSON</span>
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleImportFile}
                      className="sr-only"
                      id="import-json-input"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-[14px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      <Upload className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                      <span>Import JSON</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmWipeOpen(true)}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-[14px] font-semibold text-[var(--danger)] hover:bg-[var(--surface-hover)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span>Delete all data</span>
                    </button>
                  </div>

                  {pendingImport && (
                    <div className="rounded-xl border border-[var(--accent)] bg-[var(--bg)] p-4 space-y-3">
                      <p className="text-[14px] text-[var(--text-primary)]">
                        Backup verified:{" "}
                        <span className="font-semibold">
                          {pendingImport.apps.length}{" "}
                          {pendingImport.apps.length === 1 ? "app" : "apps"}
                        </span>{" "}
                        (schema v{pendingImport.version}). Choose how to import:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void executeImport("merge")}
                          className="rounded-xl bg-[var(--accent)] px-4 py-2 text-[14px] font-semibold text-[var(--accent-text)]"
                        >
                          Merge (skip duplicates)
                        </button>
                        <button
                          type="button"
                          onClick={() => void executeImport("replace")}
                          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-[14px] font-semibold text-[var(--danger)] hover:bg-[var(--surface-hover)]"
                        >
                          Replace existing
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingImport(null)}
                          className="rounded-xl border border-[var(--border)] px-3 py-2 text-[14px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {dataMessage && (
                    <p
                      role={dataMessage.type === "error" ? "alert" : "status"}
                      className={`text-[14px] ${
                        dataMessage.type === "error"
                          ? "text-[var(--danger)]"
                          : "text-[var(--accent-label)]"
                      }`}
                    >
                      {dataMessage.text}
                    </p>
                  )}
                </section>

                {/* About & PWA Install */}
                <section
                  aria-labelledby="settings-about-heading"
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
                >
                  <h2
                    id="settings-about-heading"
                    className="text-[16px] font-semibold text-[var(--text-primary)]"
                  >
                    About
                  </h2>
                  {installAvailable && (
                    <button
                      type="button"
                      onClick={() => void triggerPwaInstall()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-[14px] font-semibold text-[var(--accent-text)] hover:opacity-90"
                    >
                      <Smartphone className="h-4 w-4" aria-hidden="true" />
                      <span>Install Zenith app</span>
                    </button>
                  )}
                  <p className="text-[14px] text-[var(--text-secondary)]">
                    Zenith v1.1.0 &mdash; Public web-app directory &amp; admin dashboard.
                  </p>
                  <a
                    href="https://github.com/Ruchit-thakkar/Zenith"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--accent-label)] hover:underline"
                  >
                    <span>Source &amp; feedback</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </section>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (< 768px), hidden when virtual keyboard is open */}
      {!keyboardOpen && (
        <nav
          aria-label="Admin navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-sm zenith-tab-bar-height"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? "page" : undefined}
                className={`flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[12px] font-semibold ${
                  active ? "text-[var(--accent-label)]" : "text-[var(--text-secondary)]"
                }`}
              >
                <TabIcon id={item.id} active={active} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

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

      <ConfirmDialog
        open={confirmWipeOpen}
        title="Delete all data"
        description="This permanently deletes all saved apps, icons, preferences, and App Lock configuration from your Firebase account."
        confirmLabel="Delete all data"
        requiredPhrase="DELETE"
        destructive
        onCancel={() => setConfirmWipeOpen(false)}
        onConfirm={async () => {
          await wipeAllData();
          setConfirmWipeOpen(false);
          setDataMessage({ type: "info", text: "All account data deleted." });
        }}
      />

      <AddEditAppModal />
    </div>
  );
}
