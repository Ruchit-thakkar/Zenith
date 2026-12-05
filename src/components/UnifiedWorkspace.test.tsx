import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { AppRecord, UserPreferences } from "@/types/zenith";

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
  const sampleApps: AppRecord[] = [
    {
      id: "1",
      name: "Linear",
      url: "https://linear.app",
      openMode: "new-tab",
      orderIndex: 0,
      iconUrl: null,
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: "2",
      name: "GitHub",
      url: "https://github.com",
      openMode: "new-tab",
      orderIndex: 1,
      iconUrl: null,
      createdAt: 1001,
      updatedAt: 1001,
    },
  ];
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
      onData(sampleApps);
      return () => {};
    },
    subscribeToPreferences: (_uid: string, onData: (p: UserPreferences) => void) => {
      onData(actual.DEFAULT_USER_PREFERENCES);
      return () => {};
    },
  };
});

import { AppShell } from "@/components/AppShell";
import { ZenithProvider } from "@/components/ZenithProvider";
import HomePage from "@/app/page";

describe("Unified single-screen workspace", () => {
  it("renders inline search with shortcuts, no bottom/side nav tabs, and opens Settings drawer", async () => {
    render(
      <ZenithProvider>
        <AppShell>
          <HomePage />
        </AppShell>
      </ZenithProvider>
    );

    expect(await screen.findByText("Linear")).toBeInTheDocument();
    expect(screen.getByText("GitHub")).toBeInTheDocument();

    const searchInput = screen.getByLabelText("Search saved web apps");
    expect(screen.queryByRole("navigation", { name: "Primary navigation" })).not.toBeInTheDocument();

    // Test "/" keyboard shortcut focuses search
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(searchInput);

    // Filter live in-place
    fireEvent.change(searchInput, { target: { value: "lin" } });
    expect(screen.getByText("Linear")).toBeInTheDocument();
    expect(screen.queryByText("GitHub")).not.toBeInTheDocument();

    // Clear search
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("GitHub")).toBeInTheDocument();

    // Open Settings drawer from gear button
    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
    expect(await screen.findByRole("dialog", { name: "Settings" })).toBeInTheDocument();
  });
});
