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
  position: number;
  iconBlob: Blob | null;
  iconFallbackUrl?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AppDraft {
  name: string;
  url: string;
  openMode: OpenMode;
  iconBlob?: Blob | null;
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
  method: LockMethod;
  salt: string | null;
  hash: string | null;
  webAuthnCredentialId: string | null;
  idleTimeoutMs: number;
  failedAttempts: number;
  lockedUntil: number | null;
}

export interface ExportedApp {
  id: string;
  name: string;
  url: string;
  openMode: OpenMode;
  position: number;
  iconDataUrl?: string | null;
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
