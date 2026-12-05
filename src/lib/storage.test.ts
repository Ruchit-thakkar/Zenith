import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_LOCK_CONFIG,
  DEFAULT_SETTINGS,
  DEFAULT_USER_PREFERENCES,
  buildExportPayload,
  clearCachedLockConfig,
  extractLockConfigFromPrefs,
  extractSettingsFromPrefs,
  getCachedLockConfig,
  saveBackupEmail,
  setCachedLockConfig,
} from "@/lib/storage";
import type { AppRecord, UserPreferences } from "@/types/zenith";

describe("Firestore storage & security cache helpers", () => {
  beforeEach(() => {
    clearCachedLockConfig("user-1");
  });

  it("extracts pattern and fallback PIN config from UserPreferences", () => {
    const prefs: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      theme: "light",
      logoVariant: "cosmic",
      lockEnabled: true,
      lockType: "pattern",
      securityType: "pattern",
      lockSalt: "salt-val",
      lockHash: "hash-val",
      patternHash: "pattern-hash-val",
      fallbackPinSalt: "fb-salt",
      fallbackPinHash: "fb-hash",
    };

    const settings = extractSettingsFromPrefs(prefs);
    expect(settings.theme).toBe("light");
    expect(settings.logoVariant).toBe("cosmic");

    const lock = extractLockConfigFromPrefs(prefs);
    expect(lock.lockEnabled).toBe(true);
    expect(lock.method).toBe("pattern");
    expect(lock.salt).toBe("salt-val");
    expect(lock.hash).toBe("pattern-hash-val");
    expect(lock.fallbackPinSalt).toBe("fb-salt");
    expect(lock.fallbackPinHash).toBe("fb-hash");
  });

  it("caches lock config in localStorage for instant lock checks", () => {
    const cfg = {
      ...DEFAULT_LOCK_CONFIG,
      lockEnabled: true,
      method: "biometric" as const,
      webAuthnCredentialId: "cred-url-123",
    };
    setCachedLockConfig("user-1", cfg);
    const loaded = getCachedLockConfig("user-1");
    expect(loaded?.lockEnabled).toBe(true);
    expect(loaded?.method).toBe("biometric");
    expect(loaded?.webAuthnCredentialId).toBe("cred-url-123");

    clearCachedLockConfig("user-1");
    expect(getCachedLockConfig("user-1")).toBeNull();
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

  it("requires an active Firebase Auth user before saving a backup email", async () => {
    await expect(
      saveBackupEmail("uid-1", "primary@zenith.app", "backup@zenith.app", null)
    ).rejects.toThrow("Please sign in again before adding a backup email.");
  });
});
