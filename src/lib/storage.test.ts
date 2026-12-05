import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  DEFAULT_USER_PREFERENCES,
  buildExportPayload,
  extractLockConfigFromPrefs,
  extractSettingsFromPrefs,
} from "@/lib/storage";
import type { AppRecord, UserPreferences } from "@/types/zenith";

describe("Firestore storage helpers", () => {
  it("extracts settings and lock config from UserPreferences", () => {
    const prefs: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      theme: "light",
      logoVariant: "cosmic",
      lockEnabled: true,
      lockType: "pin",
      lockSalt: "salt-val",
      lockHash: "hash-val",
    };

    const settings = extractSettingsFromPrefs(prefs);
    expect(settings.theme).toBe("light");
    expect(settings.logoVariant).toBe("cosmic");

    const lock = extractLockConfigFromPrefs(prefs);
    expect(lock.lockEnabled).toBe(true);
    expect(lock.method).toBe("pin");
    expect(lock.salt).toBe("salt-val");
    expect(lock.hash).toBe("hash-val");
  });

  it("disables lock method when lockEnabled is false", () => {
    const lock = extractLockConfigFromPrefs({
      ...DEFAULT_USER_PREFERENCES,
      lockEnabled: false,
      lockType: "pin",
    });
    expect(lock.lockEnabled).toBe(false);
    expect(lock.method).toBe("none");
  });

  it("builds versioned export payload from current Firestore state", () => {
    const apps: AppRecord[] = [
      {
        id: "1",
        name: "GitHub",
        url: "https://github.com",
        openMode: "new-tab",
        orderIndex: 0,
        iconUrl: "https://www.google.com/s2/favicons?domain=github.com&sz=128",
        createdAt: 1000,
        updatedAt: 1000,
      },
    ];
    const payload = buildExportPayload(apps, DEFAULT_SETTINGS);
    expect(payload.app).toBe("zenith");
    expect(payload.version).toBe(1);
    expect(payload.apps).toHaveLength(1);
    expect(payload.apps[0].orderIndex).toBe(0);
  });
});
