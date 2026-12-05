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
  usePathname: () => "/",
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
    resolveWorkspaceForUser: async (uid: string, email: string | null) => ({
      workspaceUid: uid,
      primaryEmail: email,
      isBackupSession: false,
    }),
    subscribeToUserProfile: (_uid: string, onData: (p: { primaryEmail: string | null; backupEmail: string | null; updatedAt: number }) => void) => {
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

import { AppShell } from "@/components/AppShell";
import { ZenithProvider } from "@/components/ZenithProvider";
import { DEFAULT_USER_PREFERENCES } from "@/lib/storage";

describe("Logo and favicon toggle in Settings drawer", () => {
  beforeEach(() => {
    mockState.reset(DEFAULT_USER_PREFERENCES);
    document.head.querySelectorAll('link[rel*="icon"]').forEach((el) => el.remove());
  });

  it("toggles between both uploaded logos, syncs Firestore preference, and updates document favicon", async () => {
    render(
      <ZenithProvider>
        <AppShell>
          <div>Home Content</div>
        </AppShell>
      </ZenithProvider>
    );

    const settingsBtn = await screen.findByRole("button", { name: "Open settings" });

    await waitFor(() => {
      const iconLink = document.head.querySelector<HTMLLinkElement>('link[rel*="icon"]');
      expect(iconLink?.getAttribute("href")).toBe("/logos/zenith-logo-1.jpg");
    });

    fireEvent.click(settingsBtn);

    const cosmicRadio = await screen.findByRole("radio", { name: /Singularity/i });
    fireEvent.click(cosmicRadio);

    await waitFor(() => {
      const iconLink = document.head.querySelector<HTMLLinkElement>('link[rel*="icon"]');
      expect(iconLink?.getAttribute("href")).toBe("/logos/zenith-logo-2.jpg");
      expect(mockState.getPrefs()?.logoVariant).toBe("cosmic");
    });

    const vectorRadio = screen.getByRole("radio", { name: /Eclipse/i });
    fireEvent.click(vectorRadio);

    await waitFor(() => {
      const iconLink = document.head.querySelector<HTMLLinkElement>('link[rel*="icon"]');
      expect(iconLink?.getAttribute("href")).toBe("/logos/zenith-logo-1.jpg");
      expect(mockState.getPrefs()?.logoVariant).toBe("vector");
    });
  });
});
