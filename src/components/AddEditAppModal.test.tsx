import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AppRecord, UserPreferences } from "@/types/zenith";

const mockState = vi.hoisted(() => {
  let apps: AppRecord[] = [];
  let appsListener: ((apps: AppRecord[]) => void) | null = null;
  let prefsListener: ((prefs: UserPreferences) => void) | null = null;
  return {
    reset() {
      apps = [];
      appsListener = null;
      prefsListener = null;
    },
    getApps: () => apps,
    setAppsListener: (cb: (a: AppRecord[]) => void) => {
      appsListener = cb;
      cb(apps);
    },
    setPrefsListener: (cb: (p: UserPreferences) => void) => {
      prefsListener = cb;
    },
    pushApp: (rec: AppRecord) => {
      apps = [...apps, rec];
      appsListener?.(apps);
    },
    emitPrefs: (prefs: UserPreferences) => {
      prefsListener?.(prefs);
    },
  };
});

vi.mock("@/lib/firebase", () => ({
  firebaseApp: {},
  auth: {},
  db: {},
  googleProvider: {},
}));

vi.mock("firebase/auth", () => ({
  getRedirectResult: vi.fn().mockResolvedValue(null),
  onAuthStateChanged: (_auth: unknown, cb: (user: { uid: string; email: string } | null) => void) => {
    cb({ uid: "user-1", email: "user@zenith.app" });
    return () => {};
  },
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/icons", () => ({
  resolveAppIconUrl: vi.fn().mockResolvedValue("https://www.google.com/s2/favicons?domain=linear.app&sz=128"),
  sanitizeUploadedIconToDataUrl: vi.fn().mockResolvedValue("data:image/png;base64,abc"),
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
      mockState.setAppsListener(onData);
      return () => {};
    },
    subscribeToPreferences: (_uid: string, onData: (p: UserPreferences) => void) => {
      mockState.setPrefsListener(onData);
      onData(actual.DEFAULT_USER_PREFERENCES);
      return () => {};
    },
    addApp: async (
      _uid: string,
      input: { name: string; url: string; openMode: "new-tab" | "standalone"; iconUrl?: string | null },
      current: AppRecord[]
    ) => {
      const rec: AppRecord = {
        id: "app-new-1",
        name: input.name,
        url: input.url.startsWith("http") ? input.url : `https://${input.url}`,
        openMode: input.openMode,
        orderIndex: current.length,
        iconUrl: input.iconUrl ?? null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      mockState.pushApp(rec);
      return rec;
    },
    updateAppIcon: vi.fn().mockResolvedValue(undefined),
  };
});

import { AddEditAppModal } from "@/components/AddEditAppModal";
import { ZenithProvider, useZenith } from "@/components/ZenithProvider";

function TestHarness() {
  const { openAddModal, apps, authReady, workspaceUid } = useZenith();
  if (!authReady || !workspaceUid) return <div>Loading...</div>;
  return (
    <div>
      <button type="button" onClick={() => openAddModal()}>
        Open Add
      </button>
      <ul>
        {apps.map((a) => (
          <li key={a.id}>{a.name}</li>
        ))}
      </ul>
      <AddEditAppModal />
    </div>
  );
}

describe("AddEditAppModal", () => {
  beforeEach(() => {
    mockState.reset();
  });

  it("validates required fields on blur and saves a valid app to Firestore", async () => {
    render(
      <ZenithProvider>
        <TestHarness />
      </ZenithProvider>
    );

    fireEvent.click(await screen.findByRole("button", { name: "Open Add" }));

    const nameInput = screen.getByLabelText("App Name");
    const urlInput = screen.getByLabelText("URL");
    const submitBtn = screen.getByRole("button", { name: "Save app" });

    expect(submitBtn).toBeDisabled();

    fireEvent.blur(nameInput);
    expect(screen.getByText("App name is required.")).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: "Linear" } });
    fireEvent.change(urlInput, { target: { value: "javascript:alert(1)" } });
    fireEvent.blur(urlInput);
    expect(screen.getByText("Only http:// and https:// URLs are allowed.")).toBeInTheDocument();
    expect(submitBtn).toBeDisabled();

    fireEvent.change(urlInput, { target: { value: "linear.app" } });
    expect(submitBtn).toBeEnabled();

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByText("Linear")).toBeInTheDocument();
    });
  });
});
