import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppShell } from "@/components/AppShell";
import { ZenithProvider } from "@/components/ZenithProvider";
import { deleteAllData, getSettings } from "@/lib/storage";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

describe("Logo and favicon toggle", () => {
  beforeEach(async () => {
    await deleteAllData();
    document.head.querySelectorAll('link[rel*="icon"]').forEach((el) => el.remove());
  });

  it("toggles between both uploaded logos and updates the document favicon", async () => {
    render(
      <ZenithProvider>
        <AppShell>
          <div>Home Content</div>
        </AppShell>
      </ZenithProvider>
    );

    const switchBtn = await screen.findByRole("button", {
      name: /Switch logo and favicon to Singularity/i,
    });

    await waitFor(() => {
      const iconLink = document.head.querySelector<HTMLLinkElement>('link[rel*="icon"]');
      expect(iconLink?.getAttribute("href")).toBe("/logos/zenith-logo-1.jpg");
    });

    fireEvent.click(switchBtn);

    await waitFor(() => {
      const iconLink = document.head.querySelector<HTMLLinkElement>('link[rel*="icon"]');
      expect(iconLink?.getAttribute("href")).toBe("/logos/zenith-logo-2.jpg");
      expect(getSettings().logoVariant).toBe("cosmic");
    });

    const switchBackBtn = screen.getByRole("button", {
      name: /Switch logo and favicon to Eclipse/i,
    });
    fireEvent.click(switchBackBtn);

    await waitFor(() => {
      const iconLink = document.head.querySelector<HTMLLinkElement>('link[rel*="icon"]');
      expect(iconLink?.getAttribute("href")).toBe("/logos/zenith-logo-1.jpg");
      expect(getSettings().logoVariant).toBe("vector");
    });
  });
});
