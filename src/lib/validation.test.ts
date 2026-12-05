import { describe, expect, it } from "vitest";
import {
  filterApps,
  isDuplicateUrl,
  moveAppLeft,
  moveAppRight,
  moveAppToTop,
  normalizeAndValidateUrl,
  reorderByIndices,
  sortApps,
  validateAppName,
  validateBackupEmail,
  validateIconFile,
  validateImportPayload,
} from "@/lib/validation";
import type { AppRecord } from "@/types/zenith";

function makeApp(overrides: Partial<AppRecord> & { id: string; name: string; url: string }): AppRecord {
  return {
    openMode: "new-tab",
    orderIndex: 0,
    iconUrl: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe("validateAppName", () => {
  it("trims whitespace and accepts 1..40 chars", () => {
    expect(validateAppName("  Linear  ")).toEqual({ valid: true, value: "Linear" });
    expect(validateAppName("a".repeat(40))).toEqual({ valid: true, value: "a".repeat(40) });
  });

  it("rejects empty or > 40 char names", () => {
    expect(validateAppName("   ").valid).toBe(false);
    expect(validateAppName("a".repeat(41)).valid).toBe(false);
  });
});

describe("validateBackupEmail", () => {
  it("normalizes valid backup email and rejects primary email match", () => {
    expect(validateBackupEmail("  Backup@Example.COM ", "primary@example.com")).toEqual({
      valid: true,
      value: "backup@example.com",
    });

    const same = validateBackupEmail("PRIMARY@example.com", "primary@example.com");
    expect(same.valid).toBe(false);
    expect(same.error).toContain("primary account email");

    expect(validateBackupEmail("not-an-email", "primary@example.com").valid).toBe(false);
  });
});

describe("normalizeAndValidateUrl", () => {
  it("prepends https:// when scheme is omitted", () => {
    const res = normalizeAndValidateUrl("linear.app/inbox");
    expect(res.valid).toBe(true);
    expect(res.value).toBe("https://linear.app/inbox");
    expect(res.hostname).toBe("linear.app");
  });

  it("allows explicit http and https schemes", () => {
    expect(normalizeAndValidateUrl("http://localhost:3000").valid).toBe(true);
    expect(normalizeAndValidateUrl("https://github.com").valid).toBe(true);
  });

  it("blocks non-http(s) schemes such as javascript: and ftp:", () => {
    expect(normalizeAndValidateUrl("javascript:alert(1)").valid).toBe(false);
    expect(normalizeAndValidateUrl("data:text/html,hi").valid).toBe(false);
    expect(normalizeAndValidateUrl("ftp://files.example.com").valid).toBe(false);
  });

  it("rejects empty or malformed URLs", () => {
    expect(normalizeAndValidateUrl("").valid).toBe(false);
    expect(normalizeAndValidateUrl("not a url !!").valid).toBe(false);
  });
});

describe("isDuplicateUrl", () => {
  const apps = [makeApp({ id: "1", name: "GitHub", url: "https://github.com/" })];

  it("detects canonical duplicates and respects excludeId", () => {
    expect(isDuplicateUrl("https://github.com", apps)).toBe(true);
    expect(isDuplicateUrl("https://github.com", apps, "1")).toBe(false);
    expect(isDuplicateUrl("https://gitlab.com", apps)).toBe(false);
  });
});

describe("validateIconFile", () => {
  it("accepts PNG and SVG up to 200 KB", () => {
    const okPng = new File([new Uint8Array(1024)], "icon.png", { type: "image/png" });
    const okSvg = new File(["<svg></svg>"], "icon.svg", { type: "image/svg+xml" });
    expect(validateIconFile(okPng).valid).toBe(true);
    expect(validateIconFile(okSvg).valid).toBe(true);
  });

  it("rejects unsupported mime types and oversized files", () => {
    const badType = new File(["abc"], "icon.jpg", { type: "image/jpeg" });
    const tooBig = new File([new Uint8Array(200 * 1024 + 1)], "big.png", {
      type: "image/png",
    });
    expect(validateIconFile(badType).valid).toBe(false);
    expect(validateIconFile(tooBig).valid).toBe(false);
  });
});

describe("reorder logic", () => {
  const apps = [
    makeApp({ id: "a", name: "A", url: "https://a.test", orderIndex: 0 }),
    makeApp({ id: "b", name: "B", url: "https://b.test", orderIndex: 1 }),
    makeApp({ id: "c", name: "C", url: "https://c.test", orderIndex: 2 }),
  ];

  it("moves left, right, to top, and by indices while normalizing orderIndex", () => {
    const left = moveAppLeft(apps, "b");
    expect(left.map((x) => `${x.id}:${x.orderIndex}`)).toEqual(["b:0", "a:1", "c:2"]);

    const right = moveAppRight(apps, "b");
    expect(right.map((x) => `${x.id}:${x.orderIndex}`)).toEqual(["a:0", "c:1", "b:2"]);

    const top = moveAppToTop(apps, "c");
    expect(top.map((x) => `${x.id}:${x.orderIndex}`)).toEqual(["c:0", "a:1", "b:2"]);

    const dragged = reorderByIndices(apps, 0, 2);
    expect(dragged.map((x) => `${x.id}:${x.orderIndex}`)).toEqual(["b:0", "c:1", "a:2"]);
  });

  it("returns original array on boundary no-ops", () => {
    expect(moveAppLeft(apps, "a")).toBe(apps);
    expect(moveAppRight(apps, "c")).toBe(apps);
    expect(moveAppToTop(apps, "a")).toBe(apps);
  });
});

describe("filterApps", () => {
  const apps = [
    makeApp({ id: "1", name: "Linear", url: "https://linear.app", orderIndex: 0 }),
    makeApp({ id: "2", name: "Docs", url: "https://nextjs.org/docs", orderIndex: 1 }),
  ];

  it("matches by app name or domain case-insensitively", () => {
    expect(filterApps(apps, "LIN")).toHaveLength(1);
    expect(filterApps(apps, "nextjs.org")).toHaveLength(1);
    expect(filterApps(apps, "")).toHaveLength(2);
    expect(filterApps(apps, "nomatch")).toHaveLength(0);
  });
});

describe("sortApps", () => {
  const apps = [
    makeApp({ id: "1", name: "Linear", url: "https://linear.app", orderIndex: 0, createdAt: 1000 }),
    makeApp({ id: "2", name: "Alpha", url: "https://alpha.app", orderIndex: 1, createdAt: 3000 }),
    makeApp({ id: "3", name: "Zed", url: "https://zed.dev", orderIndex: 2, createdAt: 2000 }),
  ];

  it("sorts by default, latest, A to Z, and Z to A", () => {
    expect(sortApps(apps, "default").map((a) => a.name)).toEqual(["Linear", "Alpha", "Zed"]);
    expect(sortApps(apps, "latest").map((a) => a.name)).toEqual(["Alpha", "Zed", "Linear"]);
    expect(sortApps(apps, "az").map((a) => a.name)).toEqual(["Alpha", "Linear", "Zed"]);
    expect(sortApps(apps, "za").map((a) => a.name)).toEqual(["Zed", "Linear", "Alpha"]);
  });
});

describe("validateImportPayload", () => {
  it("validates a well-formed export payload", () => {
    const res = validateImportPayload({
      app: "zenith",
      version: 1,
      exportedAt: "2026-12-05T00:00:00.000Z",
      apps: [
        {
          id: "u1",
          name: "Linear",
          url: "linear.app",
          openMode: "new-tab",
          orderIndex: 0,
        },
      ],
    });
    expect(res.valid).toBe(true);
    expect(res.payload?.apps[0].url).toBe("https://linear.app/");
  });

  it("rejects invalid version or unsafe URLs", () => {
    expect(validateImportPayload({ version: 99, apps: [] }).valid).toBe(false);
    expect(
      validateImportPayload({
        app: "zenith",
        version: 1,
        apps: [{ name: "Bad", url: "javascript:alert(1)" }],
      }).valid
    ).toBe(false);
  });
});
