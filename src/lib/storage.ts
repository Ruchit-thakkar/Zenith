import {
  CURRENT_EXPORT_VERSION,
  canonicalizeUrlForDuplicateCheck,
  isSafeHttpUrl,
  normalizeAndValidateUrl,
  validateAppName,
} from "@/lib/validation";
import type {
  AppRecord,
  LockConfig,
  OpenMode,
  ZenithExportPayload,
  ZenithSettings,
} from "@/types/zenith";

const DB_NAME = "zenith";
const DB_VERSION = 1;
const STORE_APPS = "apps";

const STORAGE_KEYS = {
  SETTINGS: "zenith.settings.v1",
  LOCK: "zenith.lock.v1",
  SCHEMA_VERSION: "zenith.schemaVersion",
} as const;

export const DEFAULT_IDLE_TIMEOUT_MS = 60_000;

export const DEFAULT_SETTINGS: ZenithSettings = {
  theme: "system",
  logoVariant: "vector",
  defaultOpenMode: "new-tab",
  useThirdPartyFavicons: false,
  schemaVersion: 1,
};

export const DEFAULT_LOCK_CONFIG: LockConfig = {
  method: "none",
  salt: null,
  hash: null,
  webAuthnCredentialId: null,
  idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
  failedAttempts: 0,
  lockedUntil: null,
};

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_APPS)) {
        const store = db.createObjectStore(STORE_APPS, { keyPath: "id" });
        store.createIndex("position", "position", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted."));
  });
}

function reqDone<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });
}

// ---------- Settings (localStorage) ----------

export function getSettings(): ZenithSettings {
  if (!isBrowser()) return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ZenithSettings>;
    return {
      theme:
        parsed.theme === "dark" || parsed.theme === "light" || parsed.theme === "system"
          ? parsed.theme
          : DEFAULT_SETTINGS.theme,
      logoVariant:
        parsed.logoVariant === "vector" || parsed.logoVariant === "cosmic"
          ? parsed.logoVariant
          : DEFAULT_SETTINGS.logoVariant,
      defaultOpenMode:
        parsed.defaultOpenMode === "standalone" || parsed.defaultOpenMode === "new-tab"
          ? parsed.defaultOpenMode
          : DEFAULT_SETTINGS.defaultOpenMode,
      useThirdPartyFavicons:
        typeof parsed.useThirdPartyFavicons === "boolean"
          ? parsed.useThirdPartyFavicons
          : DEFAULT_SETTINGS.useThirdPartyFavicons,
      schemaVersion:
        typeof parsed.schemaVersion === "number"
          ? parsed.schemaVersion
          : DEFAULT_SETTINGS.schemaVersion,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(patch: Partial<ZenithSettings>): ZenithSettings {
  const next = { ...getSettings(), ...patch };
  if (isBrowser()) {
    window.localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
    window.localStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, String(next.schemaVersion));
  }
  return next;
}

// ---------- Lock Config (localStorage) ----------

export function getLockConfig(): LockConfig {
  if (!isBrowser()) return DEFAULT_LOCK_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.LOCK);
    if (!raw) return DEFAULT_LOCK_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LockConfig>;
    return {
      method:
        parsed.method === "pin" ||
        parsed.method === "pattern" ||
        parsed.method === "biometric" ||
        parsed.method === "none"
          ? parsed.method
          : "none",
      salt: typeof parsed.salt === "string" ? parsed.salt : null,
      hash: typeof parsed.hash === "string" ? parsed.hash : null,
      webAuthnCredentialId:
        typeof parsed.webAuthnCredentialId === "string"
          ? parsed.webAuthnCredentialId
          : null,
      idleTimeoutMs:
        typeof parsed.idleTimeoutMs === "number" && parsed.idleTimeoutMs >= 0
          ? parsed.idleTimeoutMs
          : DEFAULT_IDLE_TIMEOUT_MS,
      failedAttempts:
        typeof parsed.failedAttempts === "number" && parsed.failedAttempts >= 0
          ? parsed.failedAttempts
          : 0,
      lockedUntil:
        typeof parsed.lockedUntil === "number" ? parsed.lockedUntil : null,
    };
  } catch {
    return DEFAULT_LOCK_CONFIG;
  }
}

export function saveLockConfig(patch: Partial<LockConfig>): LockConfig {
  const next = { ...getLockConfig(), ...patch };
  if (isBrowser()) {
    window.localStorage.setItem(STORAGE_KEYS.LOCK, JSON.stringify(next));
  }
  return next;
}

export function resetLockConfig(): LockConfig {
  if (isBrowser()) {
    window.localStorage.setItem(STORAGE_KEYS.LOCK, JSON.stringify(DEFAULT_LOCK_CONFIG));
  }
  return DEFAULT_LOCK_CONFIG;
}

// ---------- Apps (IndexedDB) ----------

export async function getAllApps(): Promise<AppRecord[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_APPS, "readonly");
    const store = tx.objectStore(STORE_APPS);
    const records = await reqDone<AppRecord[]>(store.getAll());
    await txDone(tx);
    return records.sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
  } finally {
    db.close();
  }
}

export interface CreateAppInput {
  name: string;
  url: string;
  openMode: OpenMode;
  iconBlob?: Blob | null;
  iconFallbackUrl?: string | null;
}

export async function addApp(input: CreateAppInput): Promise<AppRecord> {
  const nameCheck = validateAppName(input.name);
  if (!nameCheck.valid) throw new Error(nameCheck.error ?? "Invalid app name.");

  const urlCheck = normalizeAndValidateUrl(input.url);
  if (!urlCheck.valid || !isSafeHttpUrl(urlCheck.value)) {
    throw new Error(urlCheck.error ?? "Invalid URL.");
  }

  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_APPS, "readwrite");
    const store = tx.objectStore(STORE_APPS);
    const existing = await reqDone<AppRecord[]>(store.getAll());
    const maxPos = existing.reduce((max, item) => Math.max(max, item.position), -1);
    const now = Date.now();

    const record: AppRecord = {
      id: crypto.randomUUID(),
      name: nameCheck.value,
      url: urlCheck.value,
      openMode: input.openMode === "standalone" ? "standalone" : "new-tab",
      position: maxPos + 1,
      iconBlob: input.iconBlob ?? null,
      iconFallbackUrl: input.iconFallbackUrl ?? null,
      createdAt: now,
      updatedAt: now,
    };

    store.add(record);
    await txDone(tx);
    return record;
  } finally {
    db.close();
  }
}

export interface UpdateAppInput {
  name?: string;
  url?: string;
  openMode?: OpenMode;
  iconBlob?: Blob | null;
  iconFallbackUrl?: string | null;
}

export async function updateApp(id: string, patch: UpdateAppInput): Promise<AppRecord> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_APPS, "readwrite");
    const store = tx.objectStore(STORE_APPS);
    const existing = await reqDone<AppRecord | undefined>(store.get(id));
    if (!existing) {
      throw new Error("App not found.");
    }

    let nextName = existing.name;
    if (patch.name !== undefined) {
      const nameCheck = validateAppName(patch.name);
      if (!nameCheck.valid) throw new Error(nameCheck.error ?? "Invalid app name.");
      nextName = nameCheck.value;
    }

    let nextUrl = existing.url;
    if (patch.url !== undefined) {
      const urlCheck = normalizeAndValidateUrl(patch.url);
      if (!urlCheck.valid || !isSafeHttpUrl(urlCheck.value)) {
        throw new Error(urlCheck.error ?? "Invalid URL.");
      }
      nextUrl = urlCheck.value;
    }

    const nextRecord: AppRecord = {
      ...existing,
      name: nextName,
      url: nextUrl,
      openMode: patch.openMode ?? existing.openMode,
      iconBlob: patch.iconBlob !== undefined ? patch.iconBlob : existing.iconBlob,
      iconFallbackUrl:
        patch.iconFallbackUrl !== undefined
          ? patch.iconFallbackUrl
          : existing.iconFallbackUrl,
      updatedAt: Date.now(),
    };

    store.put(nextRecord);
    await txDone(tx);
    return nextRecord;
  } finally {
    db.close();
  }
}

export async function updateAppIcon(
  id: string,
  iconBlob: Blob | null,
  iconFallbackUrl: string | null = null
): Promise<AppRecord | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_APPS, "readwrite");
    const store = tx.objectStore(STORE_APPS);
    const existing = await reqDone<AppRecord | undefined>(store.get(id));
    if (!existing) {
      await txDone(tx);
      return null;
    }
    const updated: AppRecord = {
      ...existing,
      iconBlob,
      iconFallbackUrl,
      updatedAt: Date.now(),
    };
    store.put(updated);
    await txDone(tx);
    return updated;
  } finally {
    db.close();
  }
}

/**
 * Persists new position values for all affected apps in a single IndexedDB transaction.
 */
export async function reorderAppsTransaction(orderedApps: AppRecord[]): Promise<AppRecord[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_APPS, "readwrite");
    const store = tx.objectStore(STORE_APPS);
    const now = Date.now();

    const updated = orderedApps.map((app, idx) => {
      const next: AppRecord = {
        ...app,
        position: idx,
        updatedAt: app.position !== idx ? now : app.updatedAt,
      };
      store.put(next);
      return next;
    });

    await txDone(tx);
    return updated;
  } finally {
    db.close();
  }
}

export async function deleteApp(id: string): Promise<AppRecord[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_APPS, "readwrite");
    const store = tx.objectStore(STORE_APPS);
    store.delete(id);
    const remaining = await reqDone<AppRecord[]>(store.getAll());
    const sorted = remaining
      .filter((a) => a.id !== id)
      .sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)
      .map((app, idx) => {
        const normalized = { ...app, position: idx };
        store.put(normalized);
        return normalized;
      });
    await txDone(tx);
    return sorted;
  } finally {
    db.close();
  }
}

// ---------- Export / Import / Wipe ----------

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read blob."));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read blob."));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const [header, data] = dataUrl.split(",");
    if (!header || data === undefined) return null;
    const mimeMatch = header.match(/data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : "image/png";
    if (header.includes(";base64")) {
      const binary = atob(data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(data)], { type: mime });
  } catch {
    return null;
  }
}

export async function exportAllData(): Promise<ZenithExportPayload> {
  const apps = await getAllApps();
  const settings = getSettings();

  const exportedApps = await Promise.all(
    apps.map(async (app) => ({
      id: app.id,
      name: app.name,
      url: app.url,
      openMode: app.openMode,
      position: app.position,
      iconDataUrl: app.iconBlob ? await blobToDataUrl(app.iconBlob) : null,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
    }))
  );

  return {
    app: "zenith",
    version: CURRENT_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    apps: exportedApps,
  };
}

export interface ImportResult {
  addedCount: number;
  skippedCount: number;
  totalCount: number;
}

export async function importData(
  payload: ZenithExportPayload,
  mode: "replace" | "merge"
): Promise<ImportResult> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_APPS, "readwrite");
    const store = tx.objectStore(STORE_APPS);

    if (mode === "replace") {
      store.clear();
      const now = Date.now();
      payload.apps.forEach((item, index) => {
        if (!isSafeHttpUrl(item.url)) return;
        const record: AppRecord = {
          id: item.id || crypto.randomUUID(),
          name: item.name,
          url: item.url,
          openMode: item.openMode === "standalone" ? "standalone" : "new-tab",
          position: index,
          iconBlob: item.iconDataUrl ? dataUrlToBlob(item.iconDataUrl) : null,
          iconFallbackUrl: null,
          createdAt: item.createdAt || now,
          updatedAt: item.updatedAt || now,
        };
        store.put(record);
      });
      await txDone(tx);

      if (payload.settings) {
        saveSettings({
          theme: payload.settings.theme,
          logoVariant: payload.settings.logoVariant,
          defaultOpenMode: payload.settings.defaultOpenMode,
          useThirdPartyFavicons: payload.settings.useThirdPartyFavicons,
        });
      }

      return {
        addedCount: payload.apps.length,
        skippedCount: 0,
        totalCount: payload.apps.length,
      };
    }

    // Merge mode: skip duplicate URLs
    const existing = await reqDone<AppRecord[]>(store.getAll());
    const existingUrls = new Set(
      existing.map((a) => canonicalizeUrlForDuplicateCheck(a.url))
    );
    const existingIds = new Set(existing.map((a) => a.id));
    let nextPos = existing.reduce((max, item) => Math.max(max, item.position), -1) + 1;
    let addedCount = 0;
    let skippedCount = 0;

    for (const item of payload.apps) {
      if (!isSafeHttpUrl(item.url)) {
        skippedCount++;
        continue;
      }
      const canonical = canonicalizeUrlForDuplicateCheck(item.url);
      if (existingUrls.has(canonical)) {
        skippedCount++;
        continue;
      }
      existingUrls.add(canonical);
      const id = existingIds.has(item.id) ? crypto.randomUUID() : item.id;
      existingIds.add(id);

      const record: AppRecord = {
        id,
        name: item.name,
        url: item.url,
        openMode: item.openMode === "standalone" ? "standalone" : "new-tab",
        position: nextPos++,
        iconBlob: item.iconDataUrl ? dataUrlToBlob(item.iconDataUrl) : null,
        iconFallbackUrl: null,
        createdAt: item.createdAt || Date.now(),
        updatedAt: item.updatedAt || Date.now(),
      };
      store.put(record);
      addedCount++;
    }

    await txDone(tx);
    return {
      addedCount,
      skippedCount,
      totalCount: existing.length + addedCount,
    };
  } finally {
    db.close();
  }
}

export async function deleteAllData(): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_APPS, "readwrite");
    tx.objectStore(STORE_APPS).clear();
    await txDone(tx);
  } finally {
    db.close();
  }
  if (isBrowser()) {
    window.localStorage.removeItem(STORAGE_KEYS.SETTINGS);
    window.localStorage.removeItem(STORAGE_KEYS.LOCK);
    window.localStorage.removeItem(STORAGE_KEYS.SCHEMA_VERSION);
  }
}
