import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AppTileIcon } from "@/components/AppTileIcon";

describe("AppTileIcon", () => {
  it("renders full-bleed edge-to-edge favicon when iconUrl is present", () => {
    const { container } = render(
      <AppTileIcon
        app={{
          name: "Linear",
          iconUrl: "https://www.google.com/s2/favicons?domain=linear.app&sz=128",
        }}
      />
    );

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.className).toContain("w-full");
    expect(img?.className).toContain("h-full");
    expect(img?.className).toContain("object-cover");
    expect(img?.className).toContain("scale-105");
  });

  it("falls back to uppercase monogram when iconUrl fails or is missing", () => {
    const { container } = render(
      <AppTileIcon
        app={{
          name: "Linear",
          iconUrl: "https://broken.example/favicon.ico",
        }}
      />
    );

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img!);
    expect(screen.getByText("L")).toBeInTheDocument();
  });
});
