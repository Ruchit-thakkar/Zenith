import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractBaseOrigin,
  getThirdPartyFaviconUrl,
  resolveAppIconUrl,
} from "@/lib/icons";

describe("deep-link favicon origin extraction", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts base origin from deep-link URLs while preserving path-free favicon queries", () => {
    expect(extractBaseOrigin("https://example.com/app/dashboard?tab=1#top")).toBe(
      "https://example.com"
    );
    expect(extractBaseOrigin("http://localhost:3000/workspace/123")).toBe(
      "http://localhost:3000"
    );
    expect(extractBaseOrigin("javascript:alert(1)")).toBeNull();

    expect(getThirdPartyFaviconUrl("https://example.com/app/dashboard")).toBe(
      "https://www.google.com/s2/favicons?domain_url=https%3A%2F%2Fexample.com&sz=128"
    );
  });

  it("fetches manifest and root icons from base origin, never from deep-link path", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("CORS blocked"));

    const result = await resolveAppIconUrl("https://example.com/app/dashboard", true);

    expect(result).toBe(
      "https://www.google.com/s2/favicons?domain_url=https%3A%2F%2Fexample.com&sz=128"
    );

    const requestedUrls = fetchSpy.mock.calls.map((call) => String(call[0]));
    expect(requestedUrls).toEqual([
      "https://example.com/manifest.json",
      "https://example.com/manifest.webmanifest",
      "https://example.com/apple-touch-icon.png",
      "https://example.com/favicon.ico",
    ]);
  });
});
