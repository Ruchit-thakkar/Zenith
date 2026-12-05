import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  CURRENT_EXPORT_VERSION,
  canonicalizeUrlForDuplicateCheck,
  isSafeHttpUrl,
  isSafeIconUrl,
  normalizeAndValidateUrl,
  validateAppName,
} from "@/lib/validation";
import type {
  AppRecord,
  LockConfig,
  OpenMode,
  UserPreferences,
  ZenithExportPayload,
  ZenithSettings,
} from "@/types/zenith";

export const DEFAULT_IDLE_TIMEOUT_MS = 60_000;

export const DEFAULT_SETTINGS: ZenithSettings = {
  theme: "system",
  logoVariant: "vector",
  defaultOpenMode: "new-tab",
  useThirdPartyFavicons: true,
  schemaVersion: 1,
};

export const DEFAULT_LOCK_CONFIG: LockConfig = {
  lockEnabled: false,
  method: "none",
  salt: null,
  hash: null,
  webAuthnCredentialId: null,
  idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
  failedAttempts: 0,
  lockedUntil: null,
};

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  ...DEFAULT_SETTINGS,
  lockEnabled: false,
  lockType: "none",
  lockSalt: null,
  lockHash: null,
  webAuthnCredentialId: null,
  idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
  failedAttempts: 0,
  lockedUntil: null,
};

function requireDb() {
  if (!db) {
    throw new Error("Firestore is not initialized. Check Firebase environment configuration.");
  }
  return db;
}

function appsCollectionRef(uid: string) {
  return collection(requireDb(), "users", uid, "apps");
}

function appDocRef(uid: string, appId: string) {
  return doc(requireDb(), "users", uid, "apps", appId);
}

function preferencesDocRef(uid: string) {
  return doc(requireDb(), "users", uid, "settings", "preferences");
}

export function extractSettingsFromPrefs(prefs: UserPreferences): ZenithSettings {
  return {
    theme: prefs.theme,
    logoVariant: prefs.logoVariant,
    defaultOpenMode: prefs.defaultOpenMode,
    useThirdPartyFavicons: prefs.useThirdPartyFavicons,
    schemaVersion: prefs.schemaVersion,
  };
}

export function extractLockConfigFromPrefs(prefs: UserPreferences): LockConfig {
  const method = prefs.lockEnabled ? prefs.lockType : "none";
  return {
    lockEnabled: prefs.lockEnabled && method !== "none",
    method,
    salt: prefs.lockSalt,
    hash: prefs.lockHash,
    webAuthnCredentialId: prefs.webAuthnCredentialId,
    idleTimeoutMs: prefs.idleTimeoutMs,
    failedAttempts: prefs.failedAttempts,
    lockedUntil: prefs.lockedUntil,
  };
}

function normalizePreferences(raw: Record<string, unknown> | undefined): UserPreferences {
  if (!raw) return DEFAULT_USER_PREFERENCES;

  const lockType =
    raw.lockType === "pin" ||
    raw.lockType === "pattern" ||
    raw.lockType === "biometric" ||
    raw.lockType === "none"
      ? raw.lockType
      : "none";

  const lockEnabled =
    typeof raw.lockEnabled === "boolean" ? raw.lockEnabled && lockType !== "none" : lockType !== "none";

  return {
    theme:
      raw.theme === "dark" || raw.theme === "light" || raw.theme === "system"
        ? raw.theme
        : DEFAULT_SETTINGS.theme,
    logoVariant:
      raw.logoVariant === "vector" || raw.logoVariant === "cosmic"
        ? raw.logoVariant
        : DEFAULT_SETTINGS.logoVariant,
    defaultOpenMode:
      raw.defaultOpenMode === "standalone" || raw.defaultOpenMode === "new-tab"
        ? raw.defaultOpenMode
        : DEFAULT_SETTINGS.defaultOpenMode,
    useThirdPartyFavicons:
      typeof raw.useThirdPartyFavicons === "boolean"
        ? raw.useThirdPartyFavicons
        : DEFAULT_SETTINGS.useThirdPartyFavicons,
    schemaVersion:
      typeof raw.schemaVersion === "number"
        ? raw.schemaVersion
        : DEFAULT_SETTINGS.schemaVersion,
    lockEnabled,
    lockType: lockEnabled ? lockType : "none",
    lockSalt: typeof raw.lockSalt === "string" ? raw.lockSalt : null,
    lockHash: typeof raw.lockHash === "string" ? raw.lockHash : null,
    webAuthnCredentialId:
      typeof raw.webAuthnCredentialId === "string" ? raw.webAuthnCredentialId : null,
    idleTimeoutMs:
      typeof raw.idleTimeoutMs === "number" && raw.idleTimeoutMs >= 0
        ? raw.idleTimeoutMs
        : DEFAULT_IDLE_TIMEOUT_MS,
    failedAttempts:
      typeof raw.failedAttempts === "number" && raw.failedAttempts >= 0
        ? raw.failedAttempts
        : 0,
    lockedUntil: typeof raw.lockedUntil === "number" ? raw.lockedUntil : null,
  };
}

function docToAppRecord(id: string, raw: Record<string, unknown>): AppRecord {
  const url = typeof raw.url === "string" && isSafeHttpUrl(raw.url) ? raw.url : "https://example.com";
  const iconUrl =
    typeof raw.iconUrl === "string" && isSafeIconUrl(raw.iconUrl) ? raw.iconUrl : null;

  return {
    id,
    name: typeof raw.name === "string" ? raw.name : "App",
    url,
    openMode: raw.openMode === "standalone" ? "standalone" : "new-tab",
    orderIndex: typeof raw.orderIndex === "number" ? raw.orderIndex : 0,
    iconUrl,
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(),
  };
}

// ---------- Real-time Subscriptions ----------

export function subscribeToApps(
  uid: string,
  onData: (apps: AppRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(appsCollectionRef(uid), orderBy("orderIndex", "asc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const records = snapshot.docs.map((d) =>
        docToAppRecord(d.id, d.data() as Record<string, unknown>)
      );
      records.sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
      onData(records);
    },
    (error) => {
      onError?.(error);
    }
  );
}

export function subscribeToPreferences(
  uid: string,
  onData: (prefs: UserPreferences) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    preferencesDocRef(uid),
    (snapshot) => {
      const normalized = normalizePreferences(
        snapshot.exists() ? (snapshot.data() as Record<string, unknown>) : undefined
      );
      onData(normalized);
    },
    (error) => {
      onError?.(error);
    }
  );
}

// ---------- Preferences & Lock Writes ----------

export async function saveSettings(
  uid: string,
  patch: Partial<ZenithSettings>
): Promise<void> {
  await setDoc(preferencesDocRef(uid), patch, { merge: true });
}

export async function saveLockConfig(
  uid: string,
  patch: Partial<LockConfig>
): Promise<void> {
  const firestorePatch: Partial<UserPreferences> = {};
  if (patch.method !== undefined) {
    firestorePatch.lockType = patch.method;
    firestorePatch.lockEnabled = patch.method !== "none";
  }
  if (patch.lockEnabled !== undefined) {
    firestorePatch.lockEnabled = patch.lockEnabled;
    if (!patch.lockEnabled) firestorePatch.lockType = "none";
  }
  if (patch.salt !== undefined) firestorePatch.lockSalt = patch.salt;
  if (patch.hash !== undefined) firestorePatch.lockHash = patch.hash;
  if (patch.webAuthnCredentialId !== undefined) {
    firestorePatch.webAuthnCredentialId = patch.webAuthnCredentialId;
  }
  if (patch.idleTimeoutMs !== undefined) firestorePatch.idleTimeoutMs = patch.idleTimeoutMs;
  if (patch.failedAttempts !== undefined) firestorePatch.failedAttempts = patch.failedAttempts;
  if (patch.lockedUntil !== undefined) firestorePatch.lockedUntil = patch.lockedUntil;

  await setDoc(preferencesDocRef(uid), firestorePatch, { merge: true });
}

// ---------- App CRUD & Batch Reorder ----------

export interface CreateAppInput {
  name: string;
  url: string;
  openMode: OpenMode;
  iconUrl?: string | null;
}

export async function addApp(
  uid: string,
  input: CreateAppInput,
  currentApps: AppRecord[]
): Promise<AppRecord> {
  const nameCheck = validateAppName(input.name);
  if (!nameCheck.valid) throw new Error(nameCheck.error ?? "Invalid app name.");

  const urlCheck = normalizeAndValidateUrl(input.url);
  if (!urlCheck.valid || !isSafeHttpUrl(urlCheck.value)) {
    throw new Error(urlCheck.error ?? "Invalid URL.");
  }

  const maxOrder = currentApps.reduce((max, item) => Math.max(max, item.orderIndex), -1);
  const now = Date.now();
  const id = crypto.randomUUID();
  const safeIcon =
    input.iconUrl && isSafeIconUrl(input.iconUrl) ? input.iconUrl : null;

  const record: AppRecord = {
    id,
    name: nameCheck.value,
    url: urlCheck.value,
    openMode: input.openMode === "standalone" ? "standalone" : "new-tab",
    orderIndex: maxOrder + 1,
    iconUrl: safeIcon,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(appDocRef(uid, id), {
    name: record.name,
    url: record.url,
    openMode: record.openMode,
    iconUrl: record.iconUrl,
    orderIndex: record.orderIndex,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  });

  return record;
}

export interface UpdateAppInput {
  name?: string;
  url?: string;
  openMode?: OpenMode;
  iconUrl?: string | null;
}

export async function updateApp(
  uid: string,
  existing: AppRecord,
  patch: UpdateAppInput
): Promise<AppRecord> {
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

  const nextIconUrl =
    patch.iconUrl !== undefined
      ? patch.iconUrl && isSafeIconUrl(patch.iconUrl)
        ? patch.iconUrl
        : null
      : existing.iconUrl;

  const updated: AppRecord = {
    ...existing,
    name: nextName,
    url: nextUrl,
    openMode: patch.openMode ?? existing.openMode,
    iconUrl: nextIconUrl,
    updatedAt: Date.now(),
  };

  await updateDoc(appDocRef(uid, existing.id), {
    name: updated.name,
    url: updated.url,
    openMode: updated.openMode,
    iconUrl: updated.iconUrl,
    updatedAt: updated.updatedAt,
  });

  return updated;
}

export async function updateAppIcon(
  uid: string,
  appId: string,
  iconUrl: string | null
): Promise<void> {
  const safeIcon = iconUrl && isSafeIconUrl(iconUrl) ? iconUrl : null;
  await updateDoc(appDocRef(uid, appId), {
    iconUrl: safeIcon,
    updatedAt: Date.now(),
  });
}

/**
 * Writes new orderIndex values for all affected apps in a single Firestore batch.
 */
export async function reorderAppsTransaction(
  uid: string,
  orderedApps: AppRecord[]
): Promise<AppRecord[]> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  const now = Date.now();

  const updated = orderedApps.map((app, idx) => {
    const next: AppRecord = {
      ...app,
      orderIndex: idx,
      updatedAt: app.orderIndex !== idx ? now : app.updatedAt,
    };
    if (app.orderIndex !== idx) {
      batch.update(appDocRef(uid, app.id), {
        orderIndex: idx,
        updatedAt: now,
      });
    }
    return next;
  });

  await batch.commit();
  return updated;
}

export async function deleteApp(
  uid: string,
  id: string,
  currentApps: AppRecord[]
): Promise<void> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  batch.delete(appDocRef(uid, id));

  const remaining = currentApps
    .filter((a) => a.id !== id)
    .sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);

  const now = Date.now();
  remaining.forEach((app, idx) => {
    if (app.orderIndex !== idx) {
      batch.update(appDocRef(uid, app.id), {
        orderIndex: idx,
        updatedAt: now,
      });
    }
  });

  await batch.commit();
}

// ---------- Export / Import / Wipe ----------

export function buildExportPayload(
  apps: AppRecord[],
  settings: ZenithSettings
): ZenithExportPayload {
  return {
    app: "zenith",
    version: CURRENT_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    apps: apps.map((app) => ({
      id: app.id,
      name: app.name,
      url: app.url,
      openMode: app.openMode,
      orderIndex: app.orderIndex,
      iconUrl: app.iconUrl,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
    })),
  };
}

export interface ImportResult {
  addedCount: number;
  skippedCount: number;
  totalCount: number;
}

export async function importData(
  uid: string,
  payload: ZenithExportPayload,
  mode: "replace" | "merge",
  currentApps: AppRecord[]
): Promise<ImportResult> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);

  if (mode === "replace") {
    const snapshot = await getDocs(appsCollectionRef(uid));
    snapshot.docs.forEach((d) => batch.delete(d.ref));

    const now = Date.now();
    let count = 0;
    payload.apps.forEach((item, index) => {
      if (!isSafeHttpUrl(item.url)) return;
      const id = item.id || crypto.randomUUID();
      batch.set(appDocRef(uid, id), {
        name: item.name,
        url: item.url,
        openMode: item.openMode === "standalone" ? "standalone" : "new-tab",
        orderIndex: index,
        iconUrl: item.iconUrl && isSafeIconUrl(item.iconUrl) ? item.iconUrl : null,
        createdAt: item.createdAt || now,
        updatedAt: item.updatedAt || now,
      });
      count++;
    });

    if (payload.settings) {
      batch.set(
        preferencesDocRef(uid),
        {
          ...(payload.settings.theme ? { theme: payload.settings.theme } : {}),
          ...(payload.settings.logoVariant ? { logoVariant: payload.settings.logoVariant } : {}),
          ...(payload.settings.defaultOpenMode
            ? { defaultOpenMode: payload.settings.defaultOpenMode }
            : {}),
          ...(typeof payload.settings.useThirdPartyFavicons === "boolean"
            ? { useThirdPartyFavicons: payload.settings.useThirdPartyFavicons }
            : {}),
        },
        { merge: true }
      );
    }

    await batch.commit();
    return {
      addedCount: count,
      skippedCount: payload.apps.length - count,
      totalCount: count,
    };
  }

  // Merge mode: skip duplicate canonical URLs
  const existingUrls = new Set(
    currentApps.map((a) => canonicalizeUrlForDuplicateCheck(a.url))
  );
  const existingIds = new Set(currentApps.map((a) => a.id));
  let nextOrder =
    currentApps.reduce((max, item) => Math.max(max, item.orderIndex), -1) + 1;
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

    batch.set(appDocRef(uid, id), {
      name: item.name,
      url: item.url,
      openMode: item.openMode === "standalone" ? "standalone" : "new-tab",
      orderIndex: nextOrder++,
      iconUrl: item.iconUrl && isSafeIconUrl(item.iconUrl) ? item.iconUrl : null,
      createdAt: item.createdAt || Date.now(),
      updatedAt: item.updatedAt || Date.now(),
    });
    addedCount++;
  }

  await batch.commit();
  return {
    addedCount,
    skippedCount,
    totalCount: currentApps.length + addedCount,
  };
}

export async function deleteAllData(uid: string): Promise<void> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  const snapshot = await getDocs(appsCollectionRef(uid));
  snapshot.docs.forEach((d) => batch.delete(d.ref));
  batch.set(preferencesDocRef(uid), DEFAULT_USER_PREFERENCES);
  await batch.commit();
}
