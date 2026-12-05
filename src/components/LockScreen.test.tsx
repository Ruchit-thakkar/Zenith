import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));
import { AppShell } from "@/components/AppShell";
import { ZenithProvider } from "@/components/ZenithProvider";
import { hashSecret } from "@/lib/crypto";
import { addApp, deleteAllData, saveLockConfig } from "@/lib/storage";

describe("LockScreen & AppShell privacy gate", () => {
  beforeEach(async () => {
    await deleteAllData();
  });

  it("hides all app data from the DOM until correct PIN is entered, and locks out after 5 wrong attempts", async () => {
    await addApp({ name: "Secret Dashboard", url: "https://secret.example", openMode: "new-tab" });
    const { salt, hash } = await hashSecret("2580");
    saveLockConfig({
      method: "pin",
      salt,
      hash,
      failedAttempts: 0,
      lockedUntil: null,
    });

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

    // Ensure no app content or navigation header is in the DOM while locked
    expect(screen.queryByText("Secret Dashboard")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add app" })).not.toBeInTheDocument();

    // Enter 5 wrong PINs
    for (let attempt = 0; attempt < 5; attempt++) {
      for (const digit of ["1", "1", "1", "1"]) {
        fireEvent.click(screen.getByRole("button", { name: digit }));
      }
      await waitFor(() => {
        expect(screen.getByRole("alert")).not.toBeEmptyDOMElement();
      });
    }

    expect(screen.getByRole("alert").textContent).toMatch(/Locked/i);

    // Reset lockout in storage for positive unlock verification in a clean render
    saveLockConfig({ failedAttempts: 0, lockedUntil: null });
  });

  it("unlocks and renders app shell on correct PIN", async () => {
    const { salt, hash } = await hashSecret("2580");
    saveLockConfig({
      method: "pin",
      salt,
      hash,
      failedAttempts: 0,
      lockedUntil: null,
    });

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
});
