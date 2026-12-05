import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { hashSecret } from "@/lib/crypto";
import type { AppRecord, LockConfig, UserPreferences } from "@/types/zenith";

const mockState = vi.hoisted(() => {
  let prefs: UserPreferences | null = null;
  let prefsCb: ((p: UserPreferences) => void) | null = null;
  return {
    setInitialPrefs: (p: UserPreferences) => {
      prefs = p;
    },
    subscribePrefs: (cb: (p: UserPreferences) => void) => {
      prefsCb = cb;
      if (prefs) cb(prefs);
    },
    patchLock: (patch: Partial<LockConfig>) => {
      if (!prefs) return;
      prefs = {
        ...prefs,
        ...(patch.method !== undefined ? { lockType: patch.method, lockEnabled: patch.method !== "none" } : {}),
        ...(patch.lockEnabled !== undefined ? { lockEnabled: patch.lockEnabled } : {}),
        ...(patch.failedAttempts !== undefined ? { failedAttempts: patch.failedAttempts } : {}),
        ...(patch.lockedUntil !== undefined ? { lockedUntil: patch.lockedUntil } : {}),
      };
      prefsCb?.(prefs);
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
      onData([
        {
          id: "app-secret",
          name: "Secret Dashboard",
          url: "https://secret.example",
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
      mockState.subscribePrefs(onData);
      return () => {};
    },
    saveLockConfig: async (_uid: string, patch: Partial<LockConfig>) => {
      mockState.patchLock(patch);
    },
  };
});

import { AppShell } from "@/components/AppShell";
import { ZenithProvider } from "@/components/ZenithProvider";
import { DEFAULT_USER_PREFERENCES } from "@/lib/storage";

describe("LockScreen & AppShell privacy gate", () => {
  beforeEach(async () => {
    window.localStorage.clear();
    const { salt, hash } = await hashSecret("2580");
    mockState.setInitialPrefs({
      ...DEFAULT_USER_PREFERENCES,
      lockEnabled: true,
      lockType: "pin",
      lockSalt: salt,
      lockHash: hash,
      failedAttempts: 0,
      lockedUntil: null,
    });
  });

  it("hides all app data from the DOM until correct PIN is entered, and locks out after 5 wrong attempts", async () => {
    render(
      <ZenithProvider>
        <AppShell>
          <div>Secret Dashboard</div>
        </AppShell>
      </ZenithProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Enter your 4-digit PIN")).toBeInTheDocument();
    });

    expect(screen.queryByText("Secret Dashboard")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add app" })).not.toBeInTheDocument();

    for (let attempt = 0; attempt < 5; attempt++) {
      for (const digit of ["1", "1", "1", "1"]) {
        fireEvent.click(screen.getByRole("button", { name: digit }));
      }
      await waitFor(() => {
        expect(screen.getByRole("alert")).not.toBeEmptyDOMElement();
      });
    }

    expect(screen.getByRole("alert").textContent).toMatch(/Locked/i);
  });

  it("unlocks and renders app shell on correct PIN", async () => {
    render(
      <ZenithProvider>
        <AppShell>
          <div>Unlocked Content</div>
        </AppShell>
      </ZenithProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Enter your 4-digit PIN")).toBeInTheDocument();
    });

    for (const digit of ["2", "5", "8", "0"]) {
      fireEvent.click(screen.getByRole("button", { name: digit }));
    }

    await waitFor(() => {
      expect(screen.getByText("Unlocked Content")).toBeInTheDocument();
    });
  });

  it("falls back to PIN keypad when WebAuthn throws NotReadableError", async () => {
    const { salt, hash } = await hashSecret("9012");
    mockState.setInitialPrefs({
      ...DEFAULT_USER_PREFERENCES,
      lockEnabled: true,
      biometricEnabled: true,
      lockType: "biometric",
      securityType: "biometric",
      fallbackType: "pin",
      fallbackPinSalt: salt,
      fallbackPinHash: hash,
      webAuthnCredentialId: "AQIDBA",
      failedAttempts: 0,
      lockedUntil: null,
    });

    Object.defineProperty(navigator, "credentials", {
      configurable: true,
      value: {
        get: vi
          .fn()
          .mockRejectedValue(
            new DOMException("Credential manager error", "NotReadableError")
          ),
      },
    });

    render(
      <ZenithProvider>
        <AppShell>
          <div>Biometric Fallback Unlocked</div>
        </AppShell>
      </ZenithProvider>
    );

    const bioBtn = await screen.findByRole("button", {
      name: /Unlock with biometrics/i,
    });
    fireEvent.click(bioBtn);

    expect(
      await screen.findByText(/Device fingerprint prompt was blocked or unavailable/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Enter your 4-digit PIN")).toBeInTheDocument();

    for (const digit of ["9", "0", "1", "2"]) {
      fireEvent.click(screen.getByRole("button", { name: digit }));
    }

    await waitFor(() => {
      expect(screen.getByText("Biometric Fallback Unlocked")).toBeInTheDocument();
    });
  });
});
