"use client";

import React, { useRef, useState } from "react";
import { Download, ExternalLink, LogOut, Trash2, Upload, User as UserIcon } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { SecuritySettingsSection } from "@/components/SecuritySettingsSection";
import { ZenithLogo } from "@/components/ZenithLogo";
import { useZenith } from "@/components/ZenithProvider";
import { LOGO_ASSETS } from "@/lib/logos";
import { buildExportPayload } from "@/lib/storage";
import { validateImportPayload } from "@/lib/validation";
import type {
  LogoVariant,
  OpenMode,
  ThemePreference,
  ZenithExportPayload,
} from "@/types/zenith";

export default function SettingsPage() {
  const {
    user,
    logout,
    apps,
    settings,
    setTheme,
    setLogoVariant,
    updateSettings,
    importBackup,
    wipeAllData,
  } = useZenith();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingImport, setPendingImport] = useState<ZenithExportPayload | null>(null);
  const [dataMessage, setDataMessage] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);
  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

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
    } finally {
      setLoggingOut(false);
    }
  };

  return (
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
                Account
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

      {/* Appearance */}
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
            Choose which black-hole emblem is shown as the Zenith logo and browser tab favicon.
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

      {/* Opening */}
      <section
        aria-labelledby="settings-opening-heading"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
      >
        <div>
          <h2
            id="settings-opening-heading"
            className="text-[16px] font-semibold text-[var(--text-primary)]"
          >
            Opening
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
      </section>

      {/* Icons & Privacy Disclosure */}
      <section
        aria-labelledby="settings-icons-heading"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="settings-icons-heading"
              className="text-[16px] font-semibold text-[var(--text-primary)]"
            >
              Icons
            </h2>
            <p className="mt-1 text-[14px] text-[var(--text-secondary)] leading-relaxed">
              Use high-resolution third-party favicon fallback when a site blocks direct icon
              requests. When enabled, the saved app&apos;s domain is sent to Google&apos;s
              favicon endpoint (www.google.com/s2/favicons).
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

      {/* Security / App Lock */}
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
            Synced in real time to your Firebase account. Export JSON backups or import saved apps.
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

      {/* About */}
      <section
        aria-labelledby="settings-about-heading"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2"
      >
        <h2
          id="settings-about-heading"
          className="text-[16px] font-semibold text-[var(--text-primary)]"
        >
          About
        </h2>
        <p className="text-[14px] text-[var(--text-secondary)]">
          Zenith v1.1.0 &mdash; Personal web-app launcher synced with Firebase.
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
    </div>
  );
}
