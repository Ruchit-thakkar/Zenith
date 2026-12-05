import type { AppRecord, ExportedApp, OpenMode, ZenithExportPayload } from "@/types/zenith";

export const APP_NAME_MAX_LENGTH = 40;
export const ICON_MAX_BYTES = 200 * 1024;
export const CURRENT_EXPORT_VERSION = 1;

export interface NameValidationResult {
  valid: boolean;
  value: string;
  error?: string;
}

export interface UrlValidationResult {
  valid: boolean;
  value: string;
  hostname: string;
  error?: string;
}

export function validateAppName(raw: string): NameValidationResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: false, value: trimmed, error: "App name is required." };
  }
  if (trimmed.length > APP_NAME_MAX_LENGTH) {
    return {
      valid: false,
      value: trimmed,
      error: `App name must be ${APP_NAME_MAX_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true, value: trimmed };
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateBackupEmail(
  raw: string,
  primaryEmail: string | null | undefined
): NameValidationResult {
  const normalized = normalizeEmail(raw);
  if (!normalized) {
    return { valid: false, value: normalized, error: "Backup email is required." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { valid: false, value: normalized, error: "Enter a valid email address." };
  }
  if (primaryEmail && normalizeEmail(primaryEmail) === normalized) {
    return {
      valid: false,
      value: normalized,
      error: "Backup email cannot be the same as your primary account email.",
    };
  }
  return { valid: true, value: normalized };
}

export function normalizeAndValidateUrl(raw: string): UrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, value: "", hostname: "", error: "URL is required." };
  }

  // Only prepend https:// when no scheme is present.
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, value: candidate, hostname: "", error: "Enter a valid URL." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      value: candidate,
      hostname: "",
      error: "Only http:// and https:// URLs are allowed.",
    };
  }

  if (!parsed.hostname || /\s/.test(parsed.hostname)) {
    return {
      valid: false,
      value: candidate,
      hostname: "",
      error: "Enter a valid domain or host.",
    };
  }

  return {
    valid: true,
    value: parsed.toString(),
    hostname: parsed.hostname,
  };
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSafeIconUrl(url: string): boolean {
  if (
    url.startsWith("data:image/png;base64,") ||
    url.startsWith("data:image/svg+xml")
  ) {
    return true;
  }
  return isSafeHttpUrl(url);
}

export function canonicalizeUrlForDuplicateCheck(url: string): string {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.replace(/\/+$/, "") || "";
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

export function isDuplicateUrl(
  url: string,
  apps: Pick<AppRecord, "id" | "url">[],
  excludeId?: string
): boolean {
  const target = canonicalizeUrlForDuplicateCheck(url);
  return apps.some(
    (app) => app.id !== excludeId && canonicalizeUrlForDuplicateCheck(app.url) === target
  );
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

export function validateIconFile(file: File): { valid: boolean; error?: string } {
  const lowerName = file.name.toLowerCase();
  const isPng = file.type === "image/png" || lowerName.endsWith(".png");
  const isSvg = file.type === "image/svg+xml" || lowerName.endsWith(".svg");

  if (!isPng && !isSvg) {
    return { valid: false, error: "Icon must be a PNG or SVG file." };
  }
  if (file.size > ICON_MAX_BYTES) {
    return { valid: false, error: "Icon file must be 200 KB or smaller." };
  }
  return { valid: true };
}

export function filterApps(apps: AppRecord[], query: string): AppRecord[] {
  const q = query.trim().toLowerCase();
  if (!q) return apps;
  return apps.filter((app) => {
    const nameMatch = app.name.toLowerCase().includes(q);
    const domain = extractDomain(app.url).toLowerCase();
    const domainMatch = domain.includes(q);
    return nameMatch || domainMatch;
  });
}

export type AppSortMode = "default" | "latest" | "az" | "za";

export function sortApps(apps: AppRecord[], mode: AppSortMode): AppRecord[] {
  if (mode === "default") return apps;
  const copy = [...apps];
  if (mode === "latest") {
    return copy.sort((a, b) => b.createdAt - a.createdAt || a.orderIndex - b.orderIndex);
  }
  if (mode === "az") {
    return copy.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
    );
  }
  return copy.sort((a, b) =>
    b.name.localeCompare(a.name, undefined, { sensitivity: "base" })
  );
}

export function normalizePositions(apps: AppRecord[]): AppRecord[] {
  return apps.map((app, index) => ({
    ...app,
    orderIndex: index,
  }));
}

export function reorderByIndices(
  apps: AppRecord[],
  fromIndex: number,
  toIndex: number
): AppRecord[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= apps.length ||
    toIndex >= apps.length
  ) {
    return apps;
  }
  const next = [...apps];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return normalizePositions(next);
}

export function moveAppLeft(apps: AppRecord[], id: string): AppRecord[] {
  const idx = apps.findIndex((a) => a.id === id);
  if (idx <= 0) return apps;
  return reorderByIndices(apps, idx, idx - 1);
}

export function moveAppRight(apps: AppRecord[], id: string): AppRecord[] {
  const idx = apps.findIndex((a) => a.id === id);
  if (idx === -1 || idx >= apps.length - 1) return apps;
  return reorderByIndices(apps, idx, idx + 1);
}

export function moveAppToTop(apps: AppRecord[], id: string): AppRecord[] {
  const idx = apps.findIndex((a) => a.id === id);
  if (idx <= 0) return apps;
  return reorderByIndices(apps, idx, 0);
}

export interface ImportValidationResult {
  valid: boolean;
  payload?: ZenithExportPayload;
  error?: string;
}

export function validateImportPayload(raw: unknown): ImportValidationResult {
  if (!raw || typeof raw !== "object") {
    return { valid: false, error: "Invalid JSON structure." };
  }

  const obj = raw as Record<string, unknown>;
  if (obj.app !== undefined && obj.app !== "zenith") {
    return { valid: false, error: "File does not appear to be a Zenith backup." };
  }

  if (typeof obj.version !== "number" || !Number.isInteger(obj.version) || obj.version < 1) {
    return { valid: false, error: "Missing or invalid backup schema version." };
  }

  if (obj.version > CURRENT_EXPORT_VERSION) {
    return {
      valid: false,
      error: `Backup version ${obj.version} is newer than this app supports.`,
    };
  }

  if (!Array.isArray(obj.apps)) {
    return { valid: false, error: "Backup file must contain an apps array." };
  }

  const validatedApps: ExportedApp[] = [];
  for (let i = 0; i < obj.apps.length; i++) {
    const item = obj.apps[i];
    if (!item || typeof item !== "object") {
      return { valid: false, error: `Invalid app entry at index ${i}.` };
    }
    const rec = item as Record<string, unknown>;
    if (typeof rec.name !== "string") {
      return { valid: false, error: `Missing app name at index ${i}.` };
    }
    const nameCheck = validateAppName(rec.name);
    if (!nameCheck.valid) {
      return { valid: false, error: `App at index ${i}: ${nameCheck.error}` };
    }

    if (typeof rec.url !== "string") {
      return { valid: false, error: `Missing URL at index ${i}.` };
    }
    const urlCheck = normalizeAndValidateUrl(rec.url);
    if (!urlCheck.valid) {
      return { valid: false, error: `App at index ${i}: ${urlCheck.error}` };
    }

    const openMode: OpenMode =
      rec.openMode === "standalone" ? "standalone" : "new-tab";

    const rawIcon =
      typeof rec.iconUrl === "string"
        ? rec.iconUrl
        : typeof rec.iconDataUrl === "string"
          ? rec.iconDataUrl
          : null;

    const iconUrl = rawIcon && isSafeIconUrl(rawIcon) ? rawIcon : null;

    const orderIndex =
      typeof rec.orderIndex === "number"
        ? rec.orderIndex
        : typeof rec.position === "number"
          ? rec.position
          : i;

    validatedApps.push({
      id: typeof rec.id === "string" && rec.id.trim() ? rec.id : crypto.randomUUID(),
      name: nameCheck.value,
      url: urlCheck.value,
      openMode,
      orderIndex,
      iconUrl,
      createdAt: typeof rec.createdAt === "number" ? rec.createdAt : Date.now(),
      updatedAt: typeof rec.updatedAt === "number" ? rec.updatedAt : Date.now(),
    });
  }

  validatedApps.sort((a, b) => a.orderIndex - b.orderIndex);

  return {
    valid: true,
    payload: {
      app: "zenith",
      version: obj.version,
      exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt : new Date().toISOString(),
      settings:
        obj.settings && typeof obj.settings === "object"
          ? (obj.settings as ZenithExportPayload["settings"])
          : undefined,
      apps: validatedApps,
    },
  };
}
