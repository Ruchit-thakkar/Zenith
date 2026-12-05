import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AppRecord, UserPreferences, ZenithSettings } from "@/types/zenith";

const mockState = vi.hoisted(() => {
  let savedPrefs: UserPreferences | null = null;
  let prefsCb: ((p: UserPreferences) => void) | null = null;
  return {
    reset: (initial: UserPreferences) => {
      savedPrefs = initial;
      prefsCb = null;
    },
    subscribePrefs: (cb: (p: UserPreferences) => void) => {
      prefsCb = cb;
      if (savedPrefs) cb(savedPrefs);
    },
    saveSettings: (patch: Partial<ZenithSettings>) => {
      if (!savedPrefs) return;
      savedPrefs = { ...savedPrefs, ...patch };
      prefsCb?.(savedPrefs);
    },
    getPrefs: () => savedPrefs,
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/dashboard",
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("@/lib/firebase", () => ({
  firebaseApp: {},
  auth: {},
  db: {},
  googleProvider: {},
}));

vi.mock("firebase/auth", () => ({
  getRedirectResult: vi.fn().mockResolvedValue(null),
  onAuthStateChanged: (_auth: unknown, cb: (u: { uid: string; email: string } | null) => void) => {
    cb({ uid: "user-1", email: "user@zenith.app" });
    return () => {};
  },
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...actual,
    subscribeToPublicApps: (onData: (a: AppRecord[]) => void) => {
      onData([]);
      return () => {};
    },
    subscribeToPublicAppearance: (onData: (a: { logoVariant: "vector" | "cosmic"; useThirdPartyFavicons: boolean }) => void) => {
      onData({ logoVariant: "vector", useThirdPartyFavicons: true });
      return () => {};
    },
    resolveWorkspaceForUser: async (uid: string, email: string | null) => ({
      workspaceUid: uid,
      primaryEmail: email,
      isBackupSession: false,
    }),
    subscribeToUserProfile: (
      _uid: string,
      onData: (p: { primaryEmail: string | null; backupEmail: string | null; updatedAt: number }) => void
    ) => {
      onData({ primaryEmail: "user@zenith.app", backupEmail: null, updatedAt: 1000 });
      return () => {};
    },
    subscribeToApps: (_uid: string, onData: (a: AppRecord[]) => void) => {
      onData([]);
      return () => {};
    },
    subscribeToPreferences: (_uid: string, onData: (p: UserPreferences) => void) => {
      mockState.subscribePrefs(onData);
      return () => {};
    },
    saveSettings: async (_uid: string, patch: Partial<ZenithSettings>) => {
      mockState.saveSettings(patch);
    },
  };
});

import { AdminDashboard } from "@/components/AdminDashboard";
import { ZenithProvider } from "@/components/ZenithProvider";
import { DEFAULT_USER_PREFERENCES } from "@/lib/storage";

describe("PWA logo, favicon, apple-touch-icon, and manifest toggle in Admin Settings", () => {
  beforeEach(() => {
    mockState.reset(DEFAULT_USER_PREFERENCES);
    document.head
      .querySelectorAll('link[rel*="icon"], link[rel="manifest"]')
      .forEach((el) => el.remove());
  });

  it("toggles between both logos and updates PWA icon, apple-touch-icon, and manifest", async () => {
    render(
      <ZenithProvider>
        <AdminDashboard />
      </ZenithProvider>
    );

    const settingsButtons = await screen.findAllByRole("button", { name: "Settings" });
    fireEvent.click(settingsButtons[0]);

    await waitFor(() => {
      expect(
        document.head.querySelector('link[rel="icon"]')?.getAttribute("href")
      ).toBe("/icons/eclipse-192.png");
      expect(
        document.head.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href")
      ).toBe("/icons/eclipse-apple-180.png");
      expect(
        document.head.querySelector('link[rel="manifest"]')?.getAttribute("href")
      ).toBe("/manifest-eclipse.json");
    });

    const cosmicRadio = await screen.findByRole("radio", { name: /Singularity/i });
    fireEvent.click(cosmicRadio);

    await waitFor(() => {
      expect(
        document.head.querySelector('link[rel="icon"]')?.getAttribute("href")
      ).toBe("/icons/singularity-192.png");
      expect(
        document.head.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href")
      ).toBe("/icons/singularity-apple-180.png");
      expect(
        document.head.querySelector('link[rel="manifest"]')?.getAttribute("href")
      ).toBe("/manifest-singularity.json");
      expect(mockState.getPrefs()?.logoVariant).toBe("cosmic");
    });

    const vectorRadio = screen.getByRole("radio", { name: /Eclipse/i });
    fireEvent.click(vectorRadio);

    await waitFor(() => {
      expect(
        document.head.querySelector('link[rel="icon"]')?.getAttribute("href")
      ).toBe("/icons/eclipse-192.png");
      expect(
        document.head.querySelector('link[rel="manifest"]')?.getAttribute("href")
      ).toBe("/manifest-eclipse.json");
      expect(mockState.getPrefs()?.logoVariant).toBe("vector");
    });
  });
});
