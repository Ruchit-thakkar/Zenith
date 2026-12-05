import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { AppRecord, UserPreferences } from "@/types/zenith";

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
    subscribeToUserProfile: (_uid: string, onData: (p: { primaryEmail: string | null; backupEmail: string | null; updatedAt: number }) => void) => {
      onData({ primaryEmail: "user@zenith.app", backupEmail: null, updatedAt: 1000 });
      return () => {};
    },
    subscribeToApps: (_uid: string, onData: (a: AppRecord[]) => void) => {
      onData([]);
      return () => {};
    },
    subscribeToPreferences: (_uid: string, onData: (p: UserPreferences) => void) => {
      onData(actual.DEFAULT_USER_PREFERENCES);
      return () => {};
    },
  };
});

import { SecuritySettingsSection } from "@/components/SecuritySettingsSection";
import { ZenithProvider } from "@/components/ZenithProvider";
import { BIOMETRIC_UNSUPPORTED_MESSAGE } from "@/lib/crypto";

describe("SecuritySettingsSection biometric availability", () => {
  it("disables Enable Biometrics toggle and shows inline message when platform authenticator is unavailable", async () => {
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: true,
    });
    Object.defineProperty(globalThis, "PublicKeyCredential", {
      configurable: true,
      value: {
        isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(false),
      },
    });

    render(
      <ZenithProvider>
        <SecuritySettingsSection />
      </ZenithProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(BIOMETRIC_UNSUPPORTED_MESSAGE)).toBeInTheDocument();
    });

    const toggle = screen.getByRole("switch", { name: "Enable Biometrics" });
    expect(toggle).toBeDisabled();
  });
});
