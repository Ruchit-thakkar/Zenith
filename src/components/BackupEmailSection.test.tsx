import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { hashSecret } from "@/lib/crypto";
import type { AppRecord, UserPreferences, UserProfile } from "@/types/zenith";

const mockState = vi.hoisted(() => {
  let profile: UserProfile = {
    primaryEmail: "primary@zenith.app",
    backupEmail: null,
    updatedAt: 1000,
  };
  let prefs: UserPreferences | null = null;
  let profileCb: ((p: UserProfile) => void) | null = null;
  let backupSession = false;
  let workspaceUid = "primary-uid";

  return {
    reset(initialPrefs: UserPreferences, options?: { backupSession?: boolean; backupEmail?: string | null }) {
      backupSession = options?.backupSession ?? false;
      workspaceUid = "primary-uid";
      profile = {
        primaryEmail: "primary@zenith.app",
        backupEmail: options?.backupEmail ?? null,
        updatedAt: 1000,
      };
      prefs = initialPrefs;
      profileCb = null;
    },
    getProfile: () => profile,
    getWorkspaceInfo: () => ({
      workspaceUid,
      primaryEmail: "primary@zenith.app",
      isBackupSession: backupSession,
    }),
    subscribeProfile: (cb: (p: UserProfile) => void) => {
      profileCb = cb;
      cb(profile);
    },
    getPrefs: () => prefs,
    saveBackupEmail: (nextEmail: string) => {
      profile = { ...profile, backupEmail: nextEmail, updatedAt: Date.now() };
      profileCb?.(profile);
      return nextEmail;
    },
    removeBackupEmail: () => {
      profile = { ...profile, backupEmail: null, updatedAt: Date.now() };
      profileCb?.(profile);
    },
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
    const info = mockState.getWorkspaceInfo();
    cb({
      uid: info.isBackupSession ? "backup-auth-uid" : "primary-uid",
      email: info.isBackupSession ? "backup@zenith.app" : "primary@zenith.app",
    });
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
    resolveWorkspaceForUser: async () => mockState.getWorkspaceInfo(),
    subscribeToUserProfile: (_uid: string, onData: (p: UserProfile) => void) => {
      mockState.subscribeProfile(onData);
      return () => {};
    },
    subscribeToApps: (_uid: string, onData: (a: AppRecord[]) => void) => {
      onData([
        {
          id: "app-1",
          name: "Primary App",
          url: "https://primary.example",
          openMode: "new-tab",
          orderIndex: 0,
          iconUrl: null,
          createdAt: 1000,
          updatedAt: 1000,
        },
      ]);
      return () => {};
    },
    subscribeToPreferences: (_uid: string, onData: (p: UserPreferences) => void) => {
      const p = mockState.getPrefs();
      if (p) onData(p);
      return () => {};
    },
    saveBackupEmail: async (_uid: string, _primary: string | null, next: string) =>
      mockState.saveBackupEmail(next),
    removeBackupEmail: async () => mockState.removeBackupEmail(),
    saveLockConfig: async () => {},
  };
});

import { AdminDashboard } from "@/components/AdminDashboard";
import { BackupEmailSection } from "@/components/BackupEmailSection";
import { ZenithProvider } from "@/components/ZenithProvider";
import { DEFAULT_USER_PREFERENCES } from "@/lib/storage";

describe("BackupEmailSection & multi-email workspace access", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockState.reset(DEFAULT_USER_PREFERENCES);
  });

  it("validates primary email rejection and saves backup email directly when no App Security is set", async () => {
    render(
      <ZenithProvider>
        <BackupEmailSection />
      </ZenithProvider>
    );

    const input = await screen.findByPlaceholderText("Add a secondary backup email");
    const saveBtn = screen.getByRole("button", { name: "Save Backup Email" });

    fireEvent.change(input, { target: { value: "primary@zenith.app" } });
    fireEvent.click(saveBtn);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /cannot be the same as your primary account email/i
    );

    fireEvent.change(input, { target: { value: "  Backup@Zenith.app " } });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockState.getProfile().backupEmail).toBe("backup@zenith.app");
      expect(screen.getByText("backup@zenith.app")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Change" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
    });
  });

  it("gates saving and removing backup email behind App Security PIN verification when enabled", async () => {
    const { salt, hash } = await hashSecret("1357");
    mockState.reset({
      ...DEFAULT_USER_PREFERENCES,
      lockEnabled: true,
      lockType: "pin",
      securityType: "pin",
      lockSalt: salt,
      lockHash: hash,
    });

    render(
      <ZenithProvider>
        <BackupEmailSection />
      </ZenithProvider>
    );

    const input = await screen.findByPlaceholderText("Add a secondary backup email");
    fireEvent.change(input, { target: { value: "recovery@zenith.app" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Backup Email" }));

    // Security verification modal must open and block saving until PIN is entered
    expect(await screen.findByRole("dialog", { name: "Verify identity" })).toBeInTheDocument();
    expect(mockState.getProfile().backupEmail).toBeNull();

    for (const d of ["1", "3", "5", "7"]) {
      fireEvent.click(screen.getByRole("button", { name: d }));
    }

    await waitFor(() => {
      expect(mockState.getProfile().backupEmail).toBe("recovery@zenith.app");
      expect(screen.queryByRole("dialog", { name: "Verify identity" })).not.toBeInTheDocument();
    });
  });

  it("resolves primary workspace and enforces primary App Security when signed in via backup email", async () => {
    const { salt, hash } = await hashSecret("2468");
    mockState.reset(
      {
        ...DEFAULT_USER_PREFERENCES,
        lockEnabled: true,
        lockType: "pin",
        securityType: "pin",
        lockSalt: salt,
        lockHash: hash,
      },
      { backupSession: true, backupEmail: "backup@zenith.app" }
    );

    render(
      <ZenithProvider>
        <AdminDashboard />
      </ZenithProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Enter your 4-digit PIN")).toBeInTheDocument();
    });
    expect(screen.queryByText("Primary App")).not.toBeInTheDocument();

    for (const d of ["2", "4", "6", "8"]) {
      fireEvent.click(screen.getByRole("button", { name: d }));
    }

    await waitFor(() => {
      expect(screen.getByText("Primary App")).toBeInTheDocument();
    });
  });
});
