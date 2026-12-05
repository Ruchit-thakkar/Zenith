import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AppRecord, UserPreferences } from "@/types/zenith";

const mockReplace = vi.fn();
const mockState = vi.hoisted(() => {
  let currentUser: { uid: string; email: string } | null = null;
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
    setUser: (u: { uid: string; email: string } | null) => {
      currentUser = u;
    },
    getUser: () => currentUser,
    apps: sampleApps,
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: mockReplace }),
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
    cb(mockState.getUser());
    return () => {};
  },
  signOut: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...actual,
    subscribeToPublicApps: (onData: (a: AppRecord[]) => void) => {
      onData(mockState.apps);
      return () => {};
    },
    subscribeToPublicAppearance: (
      onData: (a: { logoVariant: "vector" | "cosmic"; useThirdPartyFavicons: boolean }) => void
    ) => {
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
      onData({ primaryEmail: "admin@zenith.app", backupEmail: null, updatedAt: 1000 });
      return () => {};
    },
    subscribeToApps: (_uid: string, onData: (a: AppRecord[]) => void) => {
      onData(mockState.apps);
      return () => {};
    },
    subscribeToPreferences: (_uid: string, onData: (p: UserPreferences) => void) => {
      onData(actual.DEFAULT_USER_PREFERENCES);
      return () => {};
    },
  };
});

import { AdminDashboard } from "@/components/AdminDashboard";
import { PublicDirectory } from "@/components/PublicDirectory";
import { ZenithProvider } from "@/components/ZenithProvider";

describe("Public directory (/) and Admin dashboard (/admin/dashboard) split", () => {
  beforeEach(() => {
    mockReplace.mockReset();
    mockState.setUser(null);
  });

  it("renders read-only public directory at / without login, CRUD, or navigation tabs", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    render(
      <ZenithProvider>
        <PublicDirectory />
      </ZenithProvider>
    );

    expect(await screen.findByText("Linear")).toBeInTheDocument();
    expect(screen.getByText("GitHub")).toBeInTheDocument();

    // Must not redirect or render admin controls
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Add app" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Settings" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /More actions/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();

    // Real-time search bar works
    const searchInput = screen.getByLabelText("Search web apps");
    fireEvent.change(searchInput, { target: { value: "lin" } });
    expect(screen.getByText("Linear")).toBeInTheDocument();
    expect(screen.queryByText("GitHub")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("GitHub")).toBeInTheDocument();

    // Filter button sorts by Latest, A to Z, and Z to A
    fireEvent.click(screen.getByRole("button", { name: "Filter apps" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "A to Z" }));
    let labels = Array.from(document.querySelectorAll("section[aria-label='Web app directory'] span")).map(
      (el) => el.textContent
    );
    expect(labels).toEqual(["GitHub", "Linear"]);

    fireEvent.click(screen.getByRole("button", { name: "Filter apps: A to Z" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Z to A" }));
    labels = Array.from(document.querySelectorAll("section[aria-label='Web app directory'] span")).map(
      (el) => el.textContent
    );
    expect(labels).toEqual(["Linear", "GitHub"]);

    fireEvent.click(screen.getByRole("button", { name: "Filter apps: Z to A" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Latest" }));
    labels = Array.from(document.querySelectorAll("section[aria-label='Web app directory'] span")).map(
      (el) => el.textContent
    );
    expect(labels).toEqual(["GitHub", "Linear"]);

    // Clicking an app opens its URL
    fireEvent.click(screen.getByRole("button", { name: "Linear" }));
    expect(openSpy).toHaveBeenCalledWith("https://linear.app", "_blank", "noopener,noreferrer");

    openSpy.mockRestore();
  });

  it("redirects unauthenticated visitors away from /admin/dashboard to /admin/login", async () => {
    render(
      <ZenithProvider>
        <AdminDashboard />
      </ZenithProvider>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/admin/login");
    });

    expect(screen.queryByText("Linear")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add app" })).not.toBeInTheDocument();
  });

  it("renders full CRUD controls and Home/Search/Settings tabs on /admin/dashboard when authenticated", async () => {
    mockState.setUser({ uid: "admin-1", email: "admin@zenith.app" });

    render(
      <ZenithProvider>
        <AdminDashboard />
      </ZenithProvider>
    );

    expect(await screen.findByText("Linear")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add app" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Home" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Search" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Settings" }).length).toBeGreaterThan(0);
  });
});
