"use client";

import React, { useEffect, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { useZenith } from "@/components/ZenithProvider";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import { sanitizeUploadedIcon } from "@/lib/icons";
import {
  APP_NAME_MAX_LENGTH,
  isDuplicateUrl,
  normalizeAndValidateUrl,
  validateAppName,
  validateIconFile,
} from "@/lib/validation";
import type { OpenMode } from "@/types/zenith";

export function AddEditAppModal() {
  const { modalState, closeModal, apps, settings, createApp, editApp } = useZenith();
  const { open, editingApp, prefillName } = modalState;
  const { viewportHeight } = useVisualViewport();

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [openMode, setOpenMode] = useState<OpenMode>("new-tab");
  const [customIconBlob, setCustomIconBlob] = useState<Blob | null>(null);
  const [iconChanged, setIconChanged] = useState(false);
  const [iconPreviewUrl, setIconPreviewUrl] = useState<string | null>(null);

  const [nameTouched, setNameTouched] = useState(false);
  const [urlTouched, setUrlTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [iconError, setIconError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const submitBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;

    if (editingApp) {
      setName(editingApp.name);
      setUrl(editingApp.url);
      setOpenMode(editingApp.openMode);
      setCustomIconBlob(editingApp.iconBlob);
      setIconChanged(false);
    } else {
      setName(prefillName ?? "");
      setUrl("");
      setOpenMode(settings.defaultOpenMode);
      setCustomIconBlob(null);
      setIconChanged(false);
    }

    setNameTouched(false);
    setUrlTouched(false);
    setSubmitted(false);
    setIconError(null);
    setSubmitError(null);
    setSaving(false);
  }, [open, editingApp, prefillName, settings.defaultOpenMode]);

  useEffect(() => {
    if (!customIconBlob) {
      setIconPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(customIconBlob);
    setIconPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [customIconBlob]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, closeModal]);

  if (!open) return null;

  const nameValidation = validateAppName(name);
  const urlValidation = normalizeAndValidateUrl(url);
  const isDuplicate =
    urlValidation.valid && isDuplicateUrl(urlValidation.value, apps, editingApp?.id);

  const showNameError = (nameTouched || submitted) && !nameValidation.valid;
  const showUrlError = (urlTouched || submitted) && !urlValidation.valid;
  const canSubmit = nameValidation.valid && urlValidation.valid && !saving;

  const handleIconFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setIconError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const check = validateIconFile(file);
    if (!check.valid) {
      setIconError(check.error ?? "Invalid icon file.");
      e.target.value = "";
      return;
    }

    try {
      const sanitized = await sanitizeUploadedIcon(file);
      setCustomIconBlob(sanitized);
      setIconChanged(true);
    } catch {
      setIconError("Could not read icon file.");
    }
  };

  const handleClearIcon = () => {
    setCustomIconBlob(null);
    setIconChanged(true);
    setIconError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleInputFocus = (el: HTMLElement | null) => {
    if (!el) return;
    setTimeout(() => {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      submitBtnRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 150);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setSubmitError(null);

    if (!nameValidation.valid || !urlValidation.valid) {
      return;
    }

    setSaving(true);
    try {
      if (editingApp) {
        const urlChanged = editingApp.url !== urlValidation.value;
        await editApp(
          editingApp.id,
          {
            name: nameValidation.value,
            url: urlValidation.value,
            openMode,
            iconBlob: customIconBlob,
            iconChanged,
          },
          urlChanged
        );
      } else {
        await createApp({
          name: nameValidation.value,
          url: urlValidation.value,
          openMode,
          iconBlob: customIconBlob,
        });
      }
      closeModal();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to save app.");
    } finally {
      setSaving(false);
    }
  };

  const maxModalHeight = viewportHeight ? `${Math.max(280, viewportHeight - 24)}px` : "90dvh";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-edit-modal-title"
    >
      <div
        style={{ maxHeight: maxModalHeight }}
        className="w-full md:max-w-md overflow-y-auto rounded-t-2xl md:rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl zenith-safe-bottom"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <h2
            id="add-edit-modal-title"
            className="text-[20px] font-semibold text-[var(--text-primary)]"
          >
            {editingApp ? "Edit app" : "Add app"}
          </h2>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          {/* App Name */}
          <div>
            <label
              htmlFor="app-name-input"
              className="block text-[14px] font-semibold text-[var(--text-primary)] mb-1.5"
            >
              App Name
            </label>
            <input
              ref={nameInputRef}
              id="app-name-input"
              type="text"
              required
              maxLength={APP_NAME_MAX_LENGTH + 10}
              value={name}
              placeholder="e.g. Linear"
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setNameTouched(true)}
              onFocus={(e) => handleInputFocus(e.currentTarget)}
              aria-invalid={showNameError}
              aria-describedby={showNameError ? "app-name-error" : undefined}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
            {showNameError && (
              <p id="app-name-error" className="mt-1.5 text-[12px] text-[var(--danger)]">
                {nameValidation.error}
              </p>
            )}
          </div>

          {/* URL */}
          <div>
            <label
              htmlFor="app-url-input"
              className="block text-[14px] font-semibold text-[var(--text-primary)] mb-1.5"
            >
              URL
            </label>
            <input
              id="app-url-input"
              type="url"
              inputMode="url"
              required
              value={url}
              placeholder="https://linear.app"
              onChange={(e) => setUrl(e.target.value)}
              onBlur={() => setUrlTouched(true)}
              onFocus={(e) => handleInputFocus(e.currentTarget)}
              aria-invalid={showUrlError}
              aria-describedby={
                showUrlError
                  ? "app-url-error"
                  : isDuplicate
                    ? "app-url-duplicate"
                    : undefined
              }
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
            {showUrlError && (
              <p id="app-url-error" className="mt-1.5 text-[12px] text-[var(--danger)]">
                {urlValidation.error}
              </p>
            )}
            {!showUrlError && isDuplicate && (
              <p
                id="app-url-duplicate"
                className="mt-1.5 text-[12px] text-[var(--accent-label)]"
              >
                An app with this URL is already saved. You can still save it.
              </p>
            )}
          </div>

          {/* Icon */}
          <div>
            <span className="block text-[14px] font-semibold text-[var(--text-primary)] mb-1.5">
              Icon <span className="font-normal text-[var(--text-secondary)]">(optional)</span>
            </span>
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2">
                {iconPreviewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={iconPreviewUrl}
                    alt=""
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <span className="text-[20px] font-semibold text-[var(--text-primary)]">
                    {(name.trim().charAt(0) || "Z").toUpperCase()}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  id="app-icon-upload"
                  type="file"
                  accept=".png,.svg,image/png,image/svg+xml"
                  onChange={handleIconFileChange}
                  className="sr-only"
                />
                <label
                  htmlFor="app-icon-upload"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[14px] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <Upload className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>Upload PNG / SVG</span>
                </label>

                {customIconBlob && (
                  <button
                    type="button"
                    onClick={handleClearIcon}
                    className="rounded-xl border border-[var(--border)] px-3 py-2 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Use monogram
                  </button>
                )}
              </div>
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--text-secondary)]">
              Auto-fetched in the background if left empty. Max 200 KB.
            </p>
            {iconError && (
              <p className="mt-1 text-[12px] text-[var(--danger)]">{iconError}</p>
            )}
          </div>

          {/* Open Mode */}
          <div>
            <span className="block text-[14px] font-semibold text-[var(--text-primary)] mb-1.5">
              Open Mode
            </span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Open Mode">
              <button
                type="button"
                role="radio"
                aria-checked={openMode === "new-tab"}
                onClick={() => setOpenMode("new-tab")}
                className={`rounded-xl border px-3 py-2.5 text-[14px] font-semibold transition-colors ${
                  openMode === "new-tab"
                    ? "border-[var(--accent)] bg-[var(--bg)] text-[var(--text-primary)]"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                New tab
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={openMode === "standalone"}
                onClick={() => setOpenMode("standalone")}
                className={`rounded-xl border px-3 py-2.5 text-[14px] font-semibold transition-colors ${
                  openMode === "standalone"
                    ? "border-[var(--accent)] bg-[var(--bg)] text-[var(--text-primary)]"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Standalone window
              </button>
            </div>
          </div>

          {submitError && (
            <p className="text-[12px] text-[var(--danger)]" role="alert">
              {submitError}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </button>
            <button
              ref={submitBtnRef}
              type="submit"
              disabled={!canSubmit}
              className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-[14px] font-semibold text-[var(--accent-text)] disabled:opacity-40"
            >
              {saving ? "Saving..." : editingApp ? "Save changes" : "Save app"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
