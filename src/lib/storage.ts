import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import {
  CURRENT_EXPORT_VERSION,
  canonicalizeUrlForDuplicateCheck,
  isSafeHttpUrl,
  isSafeIconUrl,
  normalizeAndValidateUrl,
  normalizeEmail,
  validateAppName,
  validateBackupEmail,
} from "@/lib/validation";
import type {
  AppRecord,
  BackupEmailMapping,
  LockConfig,
  OpenMode,
  UserPreferences,
  UserProfile,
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
  biometricEnabled: false,
  method: "none",
  salt: null,
  hash: null,
  fallbackType: null,
  fallbackPinSalt: null,
  fallbackPinHash: null,
  idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
  failedAttempts: 0,
  lockedUntil: null,
};

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  ...DEFAULT_SETTINGS,
  lockEnabled: false,
  biometricEnabled: false,
  lockType: "none",
  securityType: "none",
  lockSalt: null,
  lockHash: null,
  patternHash: null,
  fallbackType: null,
  fallbackPinSalt: null,
  fallbackPinHash: null,
  idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
  failedAttempts: 0,
  lockedUntil: null,
};

const SECURITY_CACHE_PREFIX = "zenith.security.cache.";

function securityCacheKey(uid: string): string {
  return `${SECURITY_CACHE_PREFIX}${uid}`;
}

export function getCachedLockConfig(uid: string): LockConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(securityCacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LockConfig>;
    const method =
      parsed.method === "pin" ||
      parsed.method === "pattern" ||
      parsed.method === "biometric" ||
      parsed.method === "none"
        ? parsed.method
        : "none";
    return {
      lockEnabled: Boolean(parsed.lockEnabled && method !== "none"),
      biometricEnabled: Boolean(parsed.biometricEnabled && method === "biometric"),
      method,
      salt: typeof parsed.salt === "string" ? parsed.salt : null,
      hash: typeof parsed.hash === "string" ? parsed.hash : null,
      fallbackType:
        parsed.fallbackType === "pin" || parsed.fallbackType === "pattern"
          ? parsed.fallbackType
          : typeof parsed.fallbackPinHash === "string"
            ? "pin"
            : null,
      fallbackPinSalt:
        typeof parsed.fallbackPinSalt === "string" ? parsed.fallbackPinSalt : null,
      fallbackPinHash:
        typeof parsed.fallbackPinHash === "string" ? parsed.fallbackPinHash : null,
      idleTimeoutMs:
        typeof parsed.idleTimeoutMs === "number" && parsed.idleTimeoutMs >= 0
          ? parsed.idleTimeoutMs
          : DEFAULT_IDLE_TIMEOUT_MS,
      failedAttempts:
        typeof parsed.failedAttempts === "number" && parsed.failedAttempts >= 0
          ? parsed.failedAttempts
          : 0,
      lockedUntil: typeof parsed.lockedUntil === "number" ? parsed.lockedUntil : null,
    };
  } catch {
    return null;
  }
}

export function setCachedLockConfig(uid: string, config: LockConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(securityCacheKey(uid), JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCachedLockConfig(uid: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(securityCacheKey(uid));
  } catch {
    // Ignore storage access errors
  }
}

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

function userProfileDocRef(uid: string) {
  return doc(requireDb(), "users", uid);
}

function backupEmailDocRef(normalizedEmail: string) {
  return doc(requireDb(), "backupEmails", normalizedEmail);
}

function publicAppearanceDocRef() {
  return doc(requireDb(), "public", "appearance");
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
  const rawMethod = prefs.securityType !== "none" ? prefs.securityType : prefs.lockType;
  const method = prefs.lockEnabled ? rawMethod : "none";
  const resolvedHash =
    method === "pattern" ? (prefs.patternHash ?? prefs.lockHash) : prefs.lockHash;
  const fallbackType =
    prefs.fallbackType ?? (prefs.fallbackPinHash ? "pin" : null);

  return {
    lockEnabled: prefs.lockEnabled && method !== "none",
    biometricEnabled: prefs.biometricEnabled && method === "biometric",
    method,
    salt: prefs.lockSalt,
    hash: resolvedHash,
    fallbackType,
    fallbackPinSalt: prefs.fallbackPinSalt,
    fallbackPinHash: prefs.fallbackPinHash,
    idleTimeoutMs: prefs.idleTimeoutMs,
    failedAttempts: prefs.failedAttempts,
    lockedUntil: prefs.lockedUntil,
  };
}

function parseLockMethod(val: unknown): LockConfig["method"] {
  if (val === "pin" || val === "pattern" || val === "biometric" || val === "none") {
    return val;
  }
  return "none";
}

function normalizePreferences(raw: Record<string, unknown> | undefined): UserPreferences {
  if (!raw) return DEFAULT_USER_PREFERENCES;

  const parsedType =
    raw.securityType !== undefined
      ? parseLockMethod(raw.securityType)
      : parseLockMethod(raw.lockType);

  const lockEnabled =
    typeof raw.lockEnabled === "boolean"
      ? raw.lockEnabled && parsedType !== "none"
      : parsedType !== "none";

  const effectiveType = lockEnabled ? parsedType : "none";
  const lockHash = typeof raw.lockHash === "string" ? raw.lockHash : null;
  const patternHash =
    typeof raw.patternHash === "string" ? raw.patternHash : effectiveType === "pattern" ? lockHash : null;

  const fallbackPinHash =
    typeof raw.fallbackPinHash === "string" ? raw.fallbackPinHash : null;
  const fallbackType =
    raw.fallbackType === "pin" || raw.fallbackType === "pattern"
      ? raw.fallbackType
      : fallbackPinHash
        ? "pin"
        : null;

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
    biometricEnabled:
      typeof raw.biometricEnabled === "boolean"
        ? raw.biometricEnabled && effectiveType === "biometric"
        : effectiveType === "biometric",
    lockType: effectiveType,
    securityType: effectiveType,
    lockSalt: typeof raw.lockSalt === "string" ? raw.lockSalt : null,
    lockHash,
    patternHash,
    fallbackType,
    fallbackPinSalt:
      typeof raw.fallbackPinSalt === "string" ? raw.fallbackPinSalt : null,
    fallbackPinHash,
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
  const url =
    typeof raw.url === "string" && isSafeHttpUrl(raw.url)
      ? raw.url
      : "https://example.com";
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

export interface PublicAppearance {
  logoVariant: ZenithSettings["logoVariant"];
  useThirdPartyFavicons: boolean;
}

export function subscribeToPublicApps(
  onData: (apps: AppRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = collectionGroup(requireDb(), "apps");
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

export function subscribeToPublicAppearance(
  onData: (appearance: PublicAppearance) => void
): Unsubscribe {
  return onSnapshot(
    publicAppearanceDocRef(),
    (snapshot) => {
      const raw = snapshot.exists() ? (snapshot.data() as Record<string, unknown>) : {};
      onData({
        logoVariant:
          raw.logoVariant === "vector" || raw.logoVariant === "cosmic"
            ? raw.logoVariant
            : DEFAULT_SETTINGS.logoVariant,
        useThirdPartyFavicons:
          typeof raw.useThirdPartyFavicons === "boolean"
            ? raw.useThirdPartyFavicons
            : DEFAULT_SETTINGS.useThirdPartyFavicons,
      });
    },
    () => {
      // Fall back to default public appearance if unavailable
    }
  );
}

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
      setCachedLockConfig(uid, extractLockConfigFromPrefs(normalized));
      onData(normalized);
    },
    (error) => {
      onError?.(error);
    }
  );
}

export function subscribeToUserProfile(
  uid: string,
  onData: (profile: UserProfile) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    userProfileDocRef(uid),
    (snapshot) => {
      const raw = snapshot.exists() ? (snapshot.data() as Record<string, unknown>) : {};
      onData({
        primaryEmail: typeof raw.primaryEmail === "string" ? raw.primaryEmail : null,
        backupEmail: typeof raw.backupEmail === "string" ? raw.backupEmail : null,
        updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(),
      });
    },
    (error) => {
      onError?.(error);
    }
  );
}

export interface WorkspaceResolution {
  workspaceUid: string;
  primaryEmail: string | null;
  isBackupSession: boolean;
}

export async function resolveWorkspaceForUser(
  authUid: string,
  authEmail: string | null
): Promise<WorkspaceResolution> {
  const normalized = authEmail ? normalizeEmail(authEmail) : null;
  if (normalized) {
    try {
      const mappingSnap = await getDoc(backupEmailDocRef(normalized));
      if (mappingSnap.exists()) {
        const data = mappingSnap.data() as Partial<BackupEmailMapping>;
        if (typeof data.primaryUid === "string" && data.primaryUid.length > 0) {
          return {
            workspaceUid: data.primaryUid,
            primaryEmail:
              typeof data.primaryEmail === "string" ? data.primaryEmail : normalized,
            isBackupSession: data.primaryUid !== authUid,
          };
        }
      }
    } catch {
      // Fall back to user's own uid if lookup is unavailable
    }
  }

  // Ensure primary user doc stores primaryEmail for future backup-email resolution
  if (normalized) {
    try {
      await setDoc(
        userProfileDocRef(authUid),
        { primaryEmail: normalized, updatedAt: Date.now() },
        { merge: true }
      );
    } catch {
      // Non-fatal
    }
  }

  return {
    workspaceUid: authUid,
    primaryEmail: normalized,
    isBackupSession: false,
  };
}

export async function saveBackupEmail(
  primaryUid: string,
  primaryEmail: string | null,
  nextBackupEmailRaw: string,
  previousBackupEmail: string | null
): Promise<string> {
  const activeUser = auth?.currentUser;
  if (!activeUser) {
    throw new Error("Please sign in again before adding a backup email.");
  }

  const effectivePrimaryEmail = activeUser.email ?? primaryEmail;
  const check = validateBackupEmail(nextBackupEmailRaw, effectivePrimaryEmail);
  if (!check.valid) {
    throw new Error(check.error ?? "Invalid backup email.");
  }

  const nextEmail = check.value;
  const uid = activeUser.uid;
  const normalizedPrimary = effectivePrimaryEmail ? normalizeEmail(effectivePrimaryEmail) : "";
  const userPath = `users/${uid}`;
  const backupIndexPath = `backupEmails/${nextEmail}`;

  try {
    await setDoc(
      userProfileDocRef(uid),
      {
        ...(normalizedPrimary ? { primaryEmail: normalizedPrimary } : {}),
        backupEmail: nextEmail,
        backupEmails: [nextEmail],
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "unknown";
    console.error(`[Zenith] Backup email save failed at path "${userPath}" (${code}):`, err);
    if (code === "permission-denied") {
      throw new Error(
        "Missing or insufficient permissions while saving your profile. Please verify Firestore Security Rules are published."
      );
    }
    throw err;
  }

  try {
    if (previousBackupEmail && normalizeEmail(previousBackupEmail) !== nextEmail) {
      await deleteDoc(backupEmailDocRef(normalizeEmail(previousBackupEmail)));
    }

    await setDoc(backupEmailDocRef(nextEmail), {
      primaryUid: uid,
      primaryEmail: normalizedPrimary,
      backupEmail: nextEmail,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "unknown";
    console.error(`[Zenith] Backup email lookup write failed at path "${backupIndexPath}" (${code}):`, err);
    if (code === "permission-denied") {
      throw new Error(
        "Missing or insufficient permissions on backupEmails lookup. Please publish the updated firestore.rules in Firebase Console."
      );
    }
    throw err;
  }

  return nextEmail;
}

export async function removeBackupEmail(
  _primaryUid: string,
  currentBackupEmail: string | null
): Promise<void> {
  const activeUser = auth?.currentUser;
  if (!activeUser) {
    throw new Error("Please sign in again before removing a backup email.");
  }

  const uid = activeUser.uid;
  const userPath = `users/${uid}`;

  try {
    await setDoc(
      userProfileDocRef(uid),
      {
        backupEmail: null,
        backupEmails: [],
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "unknown";
    console.error(`[Zenith] Backup email removal failed at path "${userPath}" (${code}):`, err);
    if (code === "permission-denied") {
      throw new Error(
        "Missing or insufficient permissions while updating your profile."
      );
    }
    throw err;
  }

  if (currentBackupEmail) {
    const oldEmail = normalizeEmail(currentBackupEmail);
    const backupIndexPath = `backupEmails/${oldEmail}`;
    try {
      await deleteDoc(backupEmailDocRef(oldEmail));
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "unknown";
      console.error(
        `[Zenith] Backup email lookup delete failed at path "${backupIndexPath}" (${code}):`,
        err
      );
      if (code === "permission-denied") {
        throw new Error(
          "Missing or insufficient permissions while removing the backup email lookup."
        );
      }
      throw err;
    }
  }
}

// ---------- Preferences & Lock Writes ----------

export async function saveSettings(
  uid: string,
  patch: Partial<ZenithSettings>
): Promise<void> {
  await setDoc(preferencesDocRef(uid), patch, { merge: true });

  // Mirror public visual settings (logo & third-party favicon toggle) so "/" stays in sync
  const publicPatch: Partial<PublicAppearance> = {};
  if (patch.logoVariant !== undefined) publicPatch.logoVariant = patch.logoVariant;
  if (patch.useThirdPartyFavicons !== undefined) {
    publicPatch.useThirdPartyFavicons = patch.useThirdPartyFavicons;
  }
  if (Object.keys(publicPatch).length > 0) {
    try {
      await setDoc(publicAppearanceDocRef(), publicPatch, { merge: true });
    } catch {
      // Non-fatal if public appearance doc write is restricted
    }
  }
}

export async function saveLockConfig(
  uid: string,
  patch: Partial<LockConfig>
): Promise<void> {
  const firestorePatch: Partial<UserPreferences> = {};

  if (patch.method !== undefined) {
    firestorePatch.lockType = patch.method;
    firestorePatch.securityType = patch.method;
    firestorePatch.lockEnabled = patch.method !== "none";
    firestorePatch.biometricEnabled = patch.method === "biometric";
  }
  if (patch.biometricEnabled !== undefined) {
    firestorePatch.biometricEnabled = patch.biometricEnabled;
  }
  if (patch.lockEnabled !== undefined) {
    firestorePatch.lockEnabled = patch.lockEnabled;
    if (!patch.lockEnabled) {
      firestorePatch.lockType = "none";
      firestorePatch.securityType = "none";
      firestorePatch.biometricEnabled = false;
    }
  }
  if (patch.salt !== undefined) firestorePatch.lockSalt = patch.salt;
  if (patch.hash !== undefined) {
    firestorePatch.lockHash = patch.hash;
    if (patch.method === "pattern") {
      firestorePatch.patternHash = patch.hash;
    } else if (patch.method) {
      firestorePatch.patternHash = null;
    }
  }
  if (patch.fallbackType !== undefined) {
    firestorePatch.fallbackType = patch.fallbackType;
  }
  if (patch.fallbackPinSalt !== undefined) {
    firestorePatch.fallbackPinSalt = patch.fallbackPinSalt;
  }
  if (patch.fallbackPinHash !== undefined) {
    firestorePatch.fallbackPinHash = patch.fallbackPinHash;
  }
  if (patch.idleTimeoutMs !== undefined) {
    firestorePatch.idleTimeoutMs = patch.idleTimeoutMs;
  }
  if (patch.failedAttempts !== undefined) {
    firestorePatch.failedAttempts = patch.failedAttempts;
  }
  if (patch.lockedUntil !== undefined) {
    firestorePatch.lockedUntil = patch.lockedUntil;
  }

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

export async function deleteAllData(
  uid: string,
  currentBackupEmail?: string | null
): Promise<void> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  const snapshot = await getDocs(appsCollectionRef(uid));
  snapshot.docs.forEach((d) => batch.delete(d.ref));
  batch.set(preferencesDocRef(uid), DEFAULT_USER_PREFERENCES);
  if (currentBackupEmail) {
    batch.delete(backupEmailDocRef(normalizeEmail(currentBackupEmail)));
  }
  batch.set(
    userProfileDocRef(uid),
    { backupEmail: null, updatedAt: Date.now() },
    { merge: true }
  );
  await batch.commit();
  clearCachedLockConfig(uid);
}
