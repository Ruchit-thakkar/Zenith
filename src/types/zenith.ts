export type OpenMode = "new-tab" | "standalone";

export type ThemePreference = "system" | "dark" | "light";
export type ResolvedTheme = "dark" | "light";
export type LogoVariant = "vector" | "cosmic";

export type LockMethod = "none" | "pin" | "pattern" | "biometric";

export interface AppRecord {
  id: string;
  name: string;
  url: string;
  openMode: OpenMode;
  orderIndex: number;
  iconUrl: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AppDraft {
  name: string;
  url: string;
  openMode: OpenMode;
  iconUrl?: string | null;
  iconChanged?: boolean;
}

export interface ZenithSettings {
  theme: ThemePreference;
  logoVariant: LogoVariant;
  defaultOpenMode: OpenMode;
  useThirdPartyFavicons: boolean;
  schemaVersion: number;
}

export interface LockConfig {
  lockEnabled: boolean;
  biometricEnabled: boolean;
  method: LockMethod;
  salt: string | null;
  hash: string | null;
  fallbackType: "pin" | "pattern" | null;
  fallbackPinSalt: string | null;
  fallbackPinHash: string | null;
  webAuthnCredentialId: string | null;
  idleTimeoutMs: number;
  failedAttempts: number;
  lockedUntil: number | null;
}

export interface UserPreferences extends ZenithSettings {
  lockEnabled: boolean;
  biometricEnabled: boolean;
  lockType: LockMethod;
  securityType: LockMethod;
  lockSalt: string | null;
  lockHash: string | null;
  patternHash: string | null;
  fallbackType: "pin" | "pattern" | null;
  fallbackPinSalt: string | null;
  fallbackPinHash: string | null;
  webAuthnCredentialId: string | null;
  idleTimeoutMs: number;
  failedAttempts: number;
  lockedUntil: number | null;
}

export interface UserProfile {
  primaryEmail: string | null;
  backupEmail: string | null;
  updatedAt: number;
}

export interface BackupEmailMapping {
  backupEmail: string;
  primaryUid: string;
  primaryEmail: string;
  updatedAt: number;
}

export interface ExportedApp {
  id: string;
  name: string;
  url: string;
  openMode: OpenMode;
  orderIndex: number;
  iconUrl?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ZenithExportPayload {
  app: "zenith";
  version: number;
  exportedAt: string;
  settings?: Partial<ZenithSettings>;
  apps: ExportedApp[];
}
