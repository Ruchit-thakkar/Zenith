"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getRedirectResult,
  onAuthStateChanged,
  signOut,
  type User,
} from "firebase/auth";
import { mapFirebaseAuthError } from "@/components/AuthScreen";
import { auth } from "@/lib/firebase";
import { resolveAppIconUrl } from "@/lib/icons";
import { LOGO_ASSETS, getNextLogoVariant } from "@/lib/logos";
import {
  DEFAULT_LOCK_CONFIG,
  DEFAULT_SETTINGS,
  addApp as dbAddApp,
  clearCachedLockConfig,
  deleteAllData as dbDeleteAllData,
  deleteApp as dbDeleteApp,
  extractLockConfigFromPrefs,
  extractSettingsFromPrefs,
  getCachedLockConfig,
  importData as dbImportData,
  removeBackupEmail as dbRemoveBackupEmail,
  reorderAppsTransaction,
  resolveWorkspaceForUser,
  saveBackupEmail as dbSaveBackupEmail,
  saveLockConfig,
  saveSettings,
  setCachedLockConfig,
  subscribeToApps,
  subscribeToPreferences,
  subscribeToPublicAppearance,
  subscribeToPublicApps,
  subscribeToUserProfile,
  updateApp as dbUpdateApp,
  updateAppIcon,
  type PublicAppearance,
} from "@/lib/storage";
import {
  isSafeHttpUrl,
  moveAppLeft,
  moveAppRight,
  moveAppToTop,
  reorderByIndices,
} from "@/lib/validation";
import type {
  AppDraft,
  AppRecord,
  LockConfig,
  LogoVariant,
  ResolvedTheme,
  ThemePreference,
  ZenithExportPayload,
  ZenithSettings,
} from "@/types/zenith";

interface ModalState {
  open: boolean;
  editingApp: AppRecord | null;
  prefillName?: string;
}

interface ZenithContextValue {
  // Hydration, Auth & Workspace Resolution
  mounted: boolean;
  authReady: boolean;
  authError: string | null;
  user: User | null;
  workspaceUid: string | null;
  primaryEmail: string | null;
  isBackupSession: boolean;
  backupEmail: string | null;
  saveBackupEmailAddress: (email: string) => Promise<string>;
  removeBackupEmailAddress: () => Promise<void>;
  logout: () => Promise<void>;

  // Public Directory Read-Only State
  publicApps: AppRecord[];
  publicAppsLoading: boolean;
  publicAppearance: PublicAppearance;

  // App Security Gate
  isLocked: boolean;
  lockConfig: LockConfig;
  unlockSession: () => void;
  lockSession: () => void;
  updateLockConfig: (patch: Partial<LockConfig>) => Promise<void>;

  // Theme & Settings
  settings: ZenithSettings;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
  setLogoVariant: (variant: LogoVariant) => void;
  toggleLogoVariant: () => void;
  updateSettings: (patch: Partial<ZenithSettings>) => void;

  // Admin Apps
  apps: AppRecord[];
  appsLoading: boolean;
  createApp: (draft: AppDraft) => Promise<AppRecord>;
  editApp: (id: string, draft: AppDraft, urlChanged: boolean) => Promise<AppRecord>;
  removeApp: (id: string) => Promise<void>;
  moveLeft: (id: string) => Promise<void>;
  moveRight: (id: string) => Promise<void>;
  moveToTop: (id: string) => Promise<void>;
  reorderApps: (fromIndex: number, toIndex: number) => Promise<void>;
  launchApp: (app: AppRecord) => void;
  importBackup: (
    payload: ZenithExportPayload,
    mode: "replace" | "merge"
  ) => Promise<{ addedCount: number; skippedCount: number; totalCount: number }>;
  wipeAllData: () => Promise<void>;

  // Modal & Status Banner
  modalState: ModalState;
  openAddModal: (prefillName?: string) => void;
  openEditModal: (app: AppRecord) => void;
  closeModal: () => void;
  statusMessage: string | null;
  clearStatusMessage: () => void;
}

const ZenithContext = createContext<ZenithContextValue | null>(null);

function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === "dark" || pref === "light") return pref;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  return "dark";
}

function applyThemeToDocument(pref: ThemePreference, resolved: ResolvedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (pref === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", pref);
  }
  const themeColor = resolved === "light" ? "#FFFFFF" : "#0A0A0A";
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", themeColor);
}

function applyFaviconToDocument(variant: LogoVariant) {
  if (typeof document === "undefined") return;
  const asset = LOGO_ASSETS[variant] ?? LOGO_ASSETS.vector;

  const existingIcons = document.querySelectorAll<HTMLLinkElement>(
    'link[rel*="icon"]:not([rel="apple-touch-icon"])'
  );
  if (existingIcons.length === 0) {
    const link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/png";
    link.href = asset.faviconSrc;
    document.head.appendChild(link);
  } else {
    existingIcons.forEach((link) => {
      link.type = "image/png";
      link.href = asset.faviconSrc;
    });
  }

  let appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (!appleIcon) {
    appleIcon = document.createElement("link");
    appleIcon.rel = "apple-touch-icon";
    document.head.appendChild(appleIcon);
  }
  appleIcon.href = asset.appleTouchIcon;

  let manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!manifestLink) {
    manifestLink = document.createElement("link");
    manifestLink.rel = "manifest";
    document.head.appendChild(manifestLink);
  }
  manifestLink.href = asset.manifestPath;
}

export function ZenithProvider({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);

  const [workspaceUid, setWorkspaceUid] = useState<string | null>(null);
  const [primaryEmail, setPrimaryEmail] = useState<string | null>(null);
  const [isBackupSession, setIsBackupSession] = useState(false);
  const [backupEmail, setBackupEmail] = useState<string | null>(null);

  const [publicApps, setPublicApps] = useState<AppRecord[]>([]);
  const [publicAppsLoading, setPublicAppsLoading] = useState(true);
  const [publicAppearance, setPublicAppearance] = useState<PublicAppearance>({
    logoVariant: DEFAULT_SETTINGS.logoVariant,
    useThirdPartyFavicons: DEFAULT_SETTINGS.useThirdPartyFavicons,
  });

  const [settings, setSettings] = useState<ZenithSettings>(DEFAULT_SETTINGS);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("dark");
  const [lockConfig, setLockConfig] = useState<LockConfig>(DEFAULT_LOCK_CONFIG);
  const [isLocked, setIsLocked] = useState(false);
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [appsLoading, setAppsLoading] = useState(true);

  const [modalState, setModalState] = useState<ModalState>({
    open: false,
    editingApp: null,
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const hiddenAtRef = useRef<number | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialLockCheckedForUidRef = useRef<string | null>(null);
  const lockConfigRef = useRef<LockConfig>(DEFAULT_LOCK_CONFIG);

  useEffect(() => {
    lockConfigRef.current = lockConfig;
  }, [lockConfig]);

  const showStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      setStatusMessage(null);
    }, 4500);
  }, []);

  const clearStatusMessage = useCallback(() => {
    setStatusMessage(null);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
  }, []);

  // Initial client theme & favicon setup
  useEffect(() => {
    const resolved = resolveTheme(DEFAULT_SETTINGS.theme);
    setResolvedTheme(resolved);
    applyThemeToDocument(DEFAULT_SETTINGS.theme, resolved);
    applyFaviconToDocument(DEFAULT_SETTINGS.logoVariant);
    setMounted(true);
  }, []);

  // Subscribe to public read-only directory apps & appearance
  useEffect(() => {
    if (!mounted) return;
    let unsubApps: (() => void) | undefined;
    let unsubAppearance: (() => void) | undefined;

    try {
      unsubApps = subscribeToPublicApps(
        (records) => {
          setPublicApps(records);
          setPublicAppsLoading(false);
        },
        () => {
          setPublicAppsLoading(false);
        }
      );

      unsubAppearance = subscribeToPublicAppearance((appearance) => {
        setPublicAppearance(appearance);
        if (!user) {
          applyFaviconToDocument(appearance.logoVariant);
        }
      });
    } catch {
      setPublicAppsLoading(false);
    }

    return () => {
      unsubApps?.();
      unsubAppearance?.();
    };
  }, [mounted, user]);

  // Subscribe to Firebase Auth state and resolve primary workspace
  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      setAppsLoading(false);
      return;
    }

    let cancelled = false;

    void getRedirectResult(auth).catch((err) => {
      const fbErr = err as { code?: string; message?: string };
      if (fbErr?.code) {
        setAuthError(mapFirebaseAuthError(fbErr.code, fbErr.message));
      }
    });

    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        initialLockCheckedForUidRef.current = null;
        setWorkspaceUid(null);
        setPrimaryEmail(null);
        setIsBackupSession(false);
        setBackupEmail(null);
        setApps([]);
        setAppsLoading(false);
        setLockConfig(DEFAULT_LOCK_CONFIG);
        setIsLocked(false);
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      setAppsLoading(true);
      void resolveWorkspaceForUser(firebaseUser.uid, firebaseUser.email)
        .then((resolvedWs) => {
          if (cancelled) return;
          setWorkspaceUid(resolvedWs.workspaceUid);
          setPrimaryEmail(resolvedWs.primaryEmail);
          setIsBackupSession(resolvedWs.isBackupSession);

          const cachedLock = getCachedLockConfig(resolvedWs.workspaceUid);
          if (
            cachedLock &&
            initialLockCheckedForUidRef.current !== resolvedWs.workspaceUid
          ) {
            setLockConfig(cachedLock);
            if (cachedLock.lockEnabled && cachedLock.method !== "none") {
              initialLockCheckedForUidRef.current = resolvedWs.workspaceUid;
              setIsLocked(true);
            }
          }
          setAuthReady(true);
        })
        .catch(() => {
          if (cancelled) return;
          setWorkspaceUid(firebaseUser.uid);
          setPrimaryEmail(firebaseUser.email?.trim().toLowerCase() ?? null);
          setIsBackupSession(false);
          setAuthReady(true);
        });
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Real-time Firestore subscriptions bound to resolved workspaceUid (admin only)
  useEffect(() => {
    if (!user || !workspaceUid) return;
    setAppsLoading(true);

    const unsubProfile = subscribeToUserProfile(workspaceUid, (profile) => {
      if (profile.primaryEmail) {
        setPrimaryEmail(profile.primaryEmail);
      }
      setBackupEmail(profile.backupEmail);
    });

    const unsubPrefs = subscribeToPreferences(
      workspaceUid,
      (prefs) => {
        const nextSettings = extractSettingsFromPrefs(prefs);
        const nextLock = extractLockConfigFromPrefs(prefs);
        const resolved = resolveTheme(nextSettings.theme);

        setSettings(nextSettings);
        setResolvedTheme(resolved);
        applyThemeToDocument(nextSettings.theme, resolved);
        applyFaviconToDocument(nextSettings.logoVariant);
        setLockConfig(nextLock);

        if (initialLockCheckedForUidRef.current !== workspaceUid) {
          initialLockCheckedForUidRef.current = workspaceUid;
          setIsLocked(nextLock.lockEnabled && nextLock.method !== "none");
        }
      },
      () => {
        showStatus("Unable to sync preferences from Firestore.");
      }
    );

    const unsubApps = subscribeToApps(
      workspaceUid,
      (records) => {
        setApps(records);
        setAppsLoading(false);
      },
      () => {
        setAppsLoading(false);
        showStatus("Unable to sync apps from Firestore.");
      }
    );

    return () => {
      unsubProfile();
      unsubPrefs();
      unsubApps();
    };
  }, [user, workspaceUid, showStatus]);

  // System color-scheme listener when theme === "system"
  useEffect(() => {
    if (!mounted || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      if (settings.theme === "system") {
        const nextResolved = mq.matches ? "light" : "dark";
        setResolvedTheme(nextResolved);
        applyThemeToDocument("system", nextResolved);
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mounted, settings.theme]);

  // Visibility change lock check (applies only when authenticated admin)
  useEffect(() => {
    if (!mounted || typeof document === "undefined") return;

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === "visible") {
        const currentLock = lockConfigRef.current;
        if (!currentLock.lockEnabled || currentLock.method === "none") return;
        const hiddenAt = hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (hiddenAt !== null && Date.now() - hiddenAt >= currentLock.idleTimeoutMs) {
          setIsLocked(true);
          setModalState({ open: false, editingApp: null });
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [mounted]);

  const logout = useCallback(async () => {
    if (workspaceUid) {
      clearCachedLockConfig(workspaceUid);
    }
    setModalState({ open: false, editingApp: null });
    if (auth) {
      await signOut(auth);
    }
  }, [workspaceUid]);

  const saveBackupEmailAddress = useCallback(
    async (email: string): Promise<string> => {
      if (!user || !workspaceUid || isBackupSession) {
        throw new Error("Only the primary account owner can manage the backup email.");
      }
      const saved = await dbSaveBackupEmail(
        workspaceUid,
        primaryEmail ?? user.email,
        email,
        backupEmail
      );
      setBackupEmail(saved);
      return saved;
    },
    [user, workspaceUid, isBackupSession, primaryEmail, backupEmail]
  );

  const removeBackupEmailAddress = useCallback(async () => {
    if (!user || !workspaceUid || isBackupSession) {
      throw new Error("Only the primary account owner can remove the backup email.");
    }
    await dbRemoveBackupEmail(workspaceUid, backupEmail);
    setBackupEmail(null);
  }, [user, workspaceUid, isBackupSession, backupEmail]);

  const setTheme = useCallback(
    (theme: ThemePreference) => {
      const resolved = resolveTheme(theme);
      setSettings((prev) => ({ ...prev, theme }));
      setResolvedTheme(resolved);
      applyThemeToDocument(theme, resolved);
      if (workspaceUid) {
        void saveSettings(workspaceUid, { theme });
      }
    },
    [workspaceUid]
  );

  const toggleTheme = useCallback(() => {
    const nextPref: ThemePreference = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(nextPref);
  }, [resolvedTheme, setTheme]);

  const setLogoVariant = useCallback(
    (logoVariant: LogoVariant) => {
      setSettings((prev) => ({ ...prev, logoVariant }));
      applyFaviconToDocument(logoVariant);
      if (workspaceUid) {
        void saveSettings(workspaceUid, { logoVariant });
      }
    },
    [workspaceUid]
  );

  const toggleLogoVariant = useCallback(() => {
    setLogoVariant(getNextLogoVariant(settings.logoVariant));
  }, [setLogoVariant, settings.logoVariant]);

  const updateSettings = useCallback(
    (patch: Partial<ZenithSettings>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
      if (patch.theme) {
        const resolved = resolveTheme(patch.theme);
        setResolvedTheme(resolved);
        applyThemeToDocument(patch.theme, resolved);
      }
      if (patch.logoVariant) {
        applyFaviconToDocument(patch.logoVariant);
      }
      if (workspaceUid) {
        void saveSettings(workspaceUid, patch);
      }
    },
    [workspaceUid]
  );

  const unlockSession = useCallback(() => {
    setIsLocked(false);
  }, []);

  const lockSession = useCallback(() => {
    if (lockConfig.lockEnabled && lockConfig.method !== "none") {
      setIsLocked(true);
      setModalState({ open: false, editingApp: null });
    }
  }, [lockConfig.lockEnabled, lockConfig.method]);

  const updateLockConfig = useCallback(
    async (patch: Partial<LockConfig>) => {
      const prev = lockConfigRef.current;
      const nextMethod =
        patch.method !== undefined
          ? patch.method
          : patch.lockEnabled === false
            ? "none"
            : prev.method;
      const nextLock: LockConfig = {
        ...prev,
        ...patch,
        method: nextMethod,
        lockEnabled:
          patch.lockEnabled !== undefined
            ? patch.lockEnabled && nextMethod !== "none"
            : nextMethod !== "none",
      };

      setLockConfig(nextLock);
      if (workspaceUid) {
        setCachedLockConfig(workspaceUid, nextLock);
        await saveLockConfig(workspaceUid, patch);
      }
    },
    [workspaceUid]
  );

  const runBackgroundIconFetch = useCallback(
    (uid: string, appId: string, url: string, allowThirdParty: boolean) => {
      void (async () => {
        const resolvedIconUrl = await resolveAppIconUrl(url, allowThirdParty);
        if (!resolvedIconUrl) return;
        await updateAppIcon(uid, appId, resolvedIconUrl);
      })();
    },
    []
  );

  const createApp = useCallback(
    async (draft: AppDraft): Promise<AppRecord> => {
      if (!workspaceUid) throw new Error("Sign in required.");
      const created = await dbAddApp(
        workspaceUid,
        {
          name: draft.name,
          url: draft.url,
          openMode: draft.openMode,
          iconUrl: draft.iconUrl ?? null,
        },
        apps
      );

      if (!draft.iconUrl) {
        runBackgroundIconFetch(
          workspaceUid,
          created.id,
          created.url,
          settings.useThirdPartyFavicons
        );
      }

      return created;
    },
    [workspaceUid, apps, runBackgroundIconFetch, settings.useThirdPartyFavicons]
  );

  const editApp = useCallback(
    async (id: string, draft: AppDraft, urlChanged: boolean): Promise<AppRecord> => {
      if (!workspaceUid) throw new Error("Sign in required.");
      const existing = apps.find((a) => a.id === id);
      if (!existing) throw new Error("App not found.");

      const updated = await dbUpdateApp(workspaceUid, existing, {
        name: draft.name,
        url: draft.url,
        openMode: draft.openMode,
        ...(draft.iconChanged
          ? { iconUrl: draft.iconUrl ?? null }
          : urlChanged
            ? { iconUrl: null }
            : {}),
      });

      if (urlChanged && !(draft.iconChanged && draft.iconUrl)) {
        runBackgroundIconFetch(
          workspaceUid,
          updated.id,
          updated.url,
          settings.useThirdPartyFavicons
        );
      }

      return updated;
    },
    [workspaceUid, apps, runBackgroundIconFetch, settings.useThirdPartyFavicons]
  );

  const removeApp = useCallback(
    async (id: string) => {
      if (!workspaceUid) return;
      await dbDeleteApp(workspaceUid, id, apps);
    },
    [workspaceUid, apps]
  );

  const persistOrder = useCallback(
    async (ordered: AppRecord[]) => {
      if (!workspaceUid) return;
      setApps(ordered);
      await reorderAppsTransaction(workspaceUid, ordered);
    },
    [workspaceUid]
  );

  const moveLeft = useCallback(
    async (id: string) => {
      const next = moveAppLeft(apps, id);
      if (next !== apps) await persistOrder(next);
    },
    [apps, persistOrder]
  );

  const moveRight = useCallback(
    async (id: string) => {
      const next = moveAppRight(apps, id);
      if (next !== apps) await persistOrder(next);
    },
    [apps, persistOrder]
  );

  const moveToTop = useCallback(
    async (id: string) => {
      const next = moveAppToTop(apps, id);
      if (next !== apps) await persistOrder(next);
    },
    [apps, persistOrder]
  );

  const reorderApps = useCallback(
    async (fromIndex: number, toIndex: number) => {
      const next = reorderByIndices(apps, fromIndex, toIndex);
      if (next !== apps) await persistOrder(next);
    },
    [apps, persistOrder]
  );

  const launchApp = useCallback(
    (app: AppRecord) => {
      if (!isSafeHttpUrl(app.url)) {
        showStatus("Blocked unsafe URL scheme.");
        return;
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        showStatus(
          `You appear to be offline. Opening "${app.name}" requires an internet connection.`
        );
        return;
      }

      if (app.openMode === "standalone") {
        window.open(
          app.url,
          "_blank",
          "noopener,noreferrer,popup=yes,width=1120,height=760"
        );
      } else {
        window.open(app.url, "_blank", "noopener,noreferrer");
      }
    },
    [showStatus]
  );

  const importBackup = useCallback(
    async (payload: ZenithExportPayload, mode: "replace" | "merge") => {
      if (!workspaceUid) throw new Error("Sign in required.");
      return dbImportData(workspaceUid, payload, mode, apps);
    },
    [workspaceUid, apps]
  );

  const wipeAllData = useCallback(async () => {
    if (!workspaceUid) return;
    await dbDeleteAllData(workspaceUid, isBackupSession ? null : backupEmail);
    setApps([]);
    if (!isBackupSession) {
      setBackupEmail(null);
    }
    setSettings(DEFAULT_SETTINGS);
    const resolved = resolveTheme(DEFAULT_SETTINGS.theme);
    setResolvedTheme(resolved);
    applyThemeToDocument(DEFAULT_SETTINGS.theme, resolved);
    applyFaviconToDocument(DEFAULT_SETTINGS.logoVariant);
    setLockConfig(DEFAULT_LOCK_CONFIG);
    setIsLocked(false);
  }, [workspaceUid, isBackupSession, backupEmail]);

  const openAddModal = useCallback((prefillName?: string) => {
    setModalState({ open: true, editingApp: null, prefillName });
  }, []);

  const openEditModal = useCallback((app: AppRecord) => {
    setModalState({ open: true, editingApp: app });
  }, []);

  const closeModal = useCallback(() => {
    setModalState({ open: false, editingApp: null });
  }, []);

  const visibleApps = useMemo(() => (isLocked ? [] : apps), [isLocked, apps]);

  const value = useMemo<ZenithContextValue>(
    () => ({
      mounted,
      authReady,
      authError,
      user,
      workspaceUid,
      primaryEmail,
      isBackupSession,
      backupEmail,
      saveBackupEmailAddress,
      removeBackupEmailAddress,
      logout,
      publicApps,
      publicAppsLoading,
      publicAppearance,
      isLocked,
      lockConfig,
      unlockSession,
      lockSession,
      updateLockConfig,
      settings,
      resolvedTheme,
      setTheme,
      toggleTheme,
      setLogoVariant,
      toggleLogoVariant,
      updateSettings,
      apps: visibleApps,
      appsLoading,
      createApp,
      editApp,
      removeApp,
      moveLeft,
      moveRight,
      moveToTop,
      reorderApps,
      launchApp,
      importBackup,
      wipeAllData,
      modalState,
      openAddModal,
      openEditModal,
      closeModal,
      statusMessage,
      clearStatusMessage,
    }),
    [
      mounted,
      authReady,
      authError,
      user,
      workspaceUid,
      primaryEmail,
      isBackupSession,
      backupEmail,
      saveBackupEmailAddress,
      removeBackupEmailAddress,
      logout,
      publicApps,
      publicAppsLoading,
      publicAppearance,
      isLocked,
      lockConfig,
      unlockSession,
      lockSession,
      updateLockConfig,
      settings,
      resolvedTheme,
      setTheme,
      toggleTheme,
      setLogoVariant,
      toggleLogoVariant,
      updateSettings,
      visibleApps,
      appsLoading,
      createApp,
      editApp,
      removeApp,
      moveLeft,
      moveRight,
      moveToTop,
      reorderApps,
      launchApp,
      importBackup,
      wipeAllData,
      modalState,
      openAddModal,
      openEditModal,
      closeModal,
      statusMessage,
      clearStatusMessage,
    ]
  );

  return <ZenithContext.Provider value={value}>{children}</ZenithContext.Provider>;
}

export function useZenith(): ZenithContextValue {
  const ctx = useContext(ZenithContext);
  if (!ctx) {
    throw new Error("useZenith must be used within a ZenithProvider.");
  }
  return ctx;
}
