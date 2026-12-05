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
import { fetchAppIcon } from "@/lib/icons";
import { LOGO_ASSETS, getNextLogoVariant } from "@/lib/logos";
import {
  DEFAULT_LOCK_CONFIG,
  DEFAULT_SETTINGS,
  addApp as dbAddApp,
  deleteAllData as dbDeleteAllData,
  deleteApp as dbDeleteApp,
  getAllApps,
  getLockConfig,
  getSettings,
  importData as dbImportData,
  reorderAppsTransaction,
  saveLockConfig,
  saveSettings,
  updateApp as dbUpdateApp,
  updateAppIcon,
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
  // Hydration & Auth gate
  mounted: boolean;
  isLocked: boolean;
  lockConfig: LockConfig;
  unlockSession: () => void;
  lockSession: () => void;
  updateLockConfig: (patch: Partial<LockConfig>) => LockConfig;

  // Theme & Settings
  settings: ZenithSettings;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
  setLogoVariant: (variant: LogoVariant) => void;
  toggleLogoVariant: () => void;
  updateSettings: (patch: Partial<ZenithSettings>) => void;

  // Apps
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
  const href = (LOGO_ASSETS[variant] ?? LOGO_ASSETS.vector).src;
  const existingIcons = document.querySelectorAll<HTMLLinkElement>('link[rel*="icon"]');
  if (existingIcons.length === 0) {
    const link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/jpeg";
    link.href = href;
    document.head.appendChild(link);
    return;
  }
  existingIcons.forEach((link) => {
    link.type = "image/jpeg";
    link.href = href;
  });
}

export function ZenithProvider({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const [settings, setSettings] = useState<ZenithSettings>(DEFAULT_SETTINGS);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("dark");
  const [lockConfig, setLockConfig] = useState<LockConfig>(DEFAULT_LOCK_CONFIG);
  const [isLocked, setIsLocked] = useState(true);
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [appsLoading, setAppsLoading] = useState(true);
  const [modalState, setModalState] = useState<ModalState>({
    open: false,
    editingApp: null,
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const hiddenAtRef = useRef<number | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const loadApps = useCallback(async () => {
    setAppsLoading(true);
    try {
      const list = await getAllApps();
      setApps(list);
    } catch {
      showStatus("Unable to read saved apps from local storage.");
    } finally {
      setAppsLoading(false);
    }
  }, [showStatus]);

  // Initial client mount: read settings, lock config, and apply theme
  useEffect(() => {
    const loadedSettings = getSettings();
    const loadedLock = getLockConfig();
    const resolved = resolveTheme(loadedSettings.theme);

    setSettings(loadedSettings);
    setResolvedTheme(resolved);
    applyThemeToDocument(loadedSettings.theme, resolved);
    applyFaviconToDocument(loadedSettings.logoVariant);

    setLockConfig(loadedLock);
    setIsLocked(loadedLock.method !== "none");
    setMounted(true);
  }, []);

  // Load apps from IndexedDB only when unlocked
  useEffect(() => {
    if (!mounted) return;
    if (isLocked) {
      // Clear in-memory apps while locked so nothing sensitive lingers in state
      setApps([]);
      return;
    }
    void loadApps();
  }, [mounted, isLocked, loadApps]);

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

  // Visibility change lock check (PRD 5.4)
  useEffect(() => {
    if (!mounted || typeof document === "undefined") return;

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === "visible") {
        const currentLock = getLockConfig();
        if (currentLock.method === "none") return;
        const hiddenAt = hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (hiddenAt !== null && Date.now() - hiddenAt >= currentLock.idleTimeoutMs) {
          setLockConfig(currentLock);
          setIsLocked(true);
          setModalState({ open: false, editingApp: null });
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [mounted]);

  const setTheme = useCallback((theme: ThemePreference) => {
    const next = saveSettings({ theme });
    const resolved = resolveTheme(theme);
    setSettings(next);
    setResolvedTheme(resolved);
    applyThemeToDocument(theme, resolved);
  }, []);

  const toggleTheme = useCallback(() => {
    const nextPref: ThemePreference = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(nextPref);
  }, [resolvedTheme, setTheme]);

  const setLogoVariant = useCallback((logoVariant: LogoVariant) => {
    const next = saveSettings({ logoVariant });
    setSettings(next);
    applyFaviconToDocument(logoVariant);
  }, []);

  const toggleLogoVariant = useCallback(() => {
    setLogoVariant(getNextLogoVariant(settings.logoVariant));
  }, [setLogoVariant, settings.logoVariant]);

  const updateSettings = useCallback((patch: Partial<ZenithSettings>) => {
    const next = saveSettings(patch);
    setSettings(next);
    if (patch.theme) {
      const resolved = resolveTheme(patch.theme);
      setResolvedTheme(resolved);
      applyThemeToDocument(patch.theme, resolved);
    }
    if (patch.logoVariant) {
      applyFaviconToDocument(patch.logoVariant);
    }
  }, []);

  const unlockSession = useCallback(() => {
    setIsLocked(false);
    setLockConfig(getLockConfig());
  }, []);

  const lockSession = useCallback(() => {
    const current = getLockConfig();
    if (current.method !== "none") {
      setIsLocked(true);
      setModalState({ open: false, editingApp: null });
    }
  }, []);

  const updateLockConfig = useCallback((patch: Partial<LockConfig>) => {
    const next = saveLockConfig(patch);
    setLockConfig(next);
    return next;
  }, []);

  const runBackgroundIconFetch = useCallback(
    (appId: string, url: string, allowThirdParty: boolean) => {
      void (async () => {
        const result = await fetchAppIcon(url, allowThirdParty);
        if (!result.blob && !result.fallbackUrl) return;
        const updated = await updateAppIcon(appId, result.blob, result.fallbackUrl);
        if (updated) {
          setApps((prev) => prev.map((a) => (a.id === appId ? updated : a)));
        }
      })();
    },
    []
  );

  const createApp = useCallback(
    async (draft: AppDraft): Promise<AppRecord> => {
      const created = await dbAddApp({
        name: draft.name,
        url: draft.url,
        openMode: draft.openMode,
        iconBlob: draft.iconBlob ?? null,
      });
      setApps((prev) => [...prev, created]);

      // Fetch icon in background if user did not supply a custom icon
      if (!draft.iconBlob) {
        runBackgroundIconFetch(created.id, created.url, settings.useThirdPartyFavicons);
      }

      return created;
    },
    [runBackgroundIconFetch, settings.useThirdPartyFavicons]
  );

  const editApp = useCallback(
    async (id: string, draft: AppDraft, urlChanged: boolean): Promise<AppRecord> => {
      const updated = await dbUpdateApp(id, {
        name: draft.name,
        url: draft.url,
        openMode: draft.openMode,
        ...(draft.iconChanged
          ? { iconBlob: draft.iconBlob ?? null, iconFallbackUrl: null }
          : urlChanged
            ? { iconBlob: null, iconFallbackUrl: null }
            : {}),
      });

      setApps((prev) => prev.map((a) => (a.id === id ? updated : a)));

      // Changing the URL re-runs icon fetching unless user uploaded a new icon in the same edit
      if (urlChanged && !(draft.iconChanged && draft.iconBlob)) {
        runBackgroundIconFetch(updated.id, updated.url, settings.useThirdPartyFavicons);
      }

      return updated;
    },
    [runBackgroundIconFetch, settings.useThirdPartyFavicons]
  );

  const removeApp = useCallback(async (id: string) => {
    const remaining = await dbDeleteApp(id);
    setApps(remaining);
  }, []);

  const persistOrder = useCallback(async (ordered: AppRecord[]) => {
    setApps(ordered);
    const saved = await reorderAppsTransaction(ordered);
    setApps(saved);
  }, []);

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
      const result = await dbImportData(payload, mode);
      const nextSettings = getSettings();
      const resolved = resolveTheme(nextSettings.theme);
      setSettings(nextSettings);
      setResolvedTheme(resolved);
      applyThemeToDocument(nextSettings.theme, resolved);
      applyFaviconToDocument(nextSettings.logoVariant);
      await loadApps();
      return result;
    },
    [loadApps]
  );

  const wipeAllData = useCallback(async () => {
    await dbDeleteAllData();
    setApps([]);
    setSettings(DEFAULT_SETTINGS);
    const resolved = resolveTheme(DEFAULT_SETTINGS.theme);
    setResolvedTheme(resolved);
    applyThemeToDocument(DEFAULT_SETTINGS.theme, resolved);
    applyFaviconToDocument(DEFAULT_SETTINGS.logoVariant);
    setLockConfig(DEFAULT_LOCK_CONFIG);
    setIsLocked(false);
  }, []);

  const openAddModal = useCallback((prefillName?: string) => {
    setModalState({ open: true, editingApp: null, prefillName });
  }, []);

  const openEditModal = useCallback((app: AppRecord) => {
    setModalState({ open: true, editingApp: app });
  }, []);

  const closeModal = useCallback(() => {
    setModalState({ open: false, editingApp: null });
  }, []);

  const value = useMemo<ZenithContextValue>(
    () => ({
      mounted,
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
      apps,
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
      apps,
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
