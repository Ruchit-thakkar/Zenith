import { ICON_MAX_BYTES } from "@/lib/validation";

const FETCH_TIMEOUT_MS = 3500;

export interface IconFetchResult {
  blob: Blob | null;
  fallbackUrl: string | null;
}

async function fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      mode: "cors",
      credentials: "omit",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchImageBlob(url: string): Promise<Blob | null> {
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") ?? "";
    const blob = await res.blob();
    if (blob.size === 0 || blob.size > ICON_MAX_BYTES * 4) return null;
    const effectiveType = blob.type || contentType;
    if (
      effectiveType &&
      !effectiveType.startsWith("image/") &&
      !effectiveType.includes("icon")
    ) {
      return null;
    }
    return blob;
  } catch {
    return null;
  }
}

async function tryManifestIcon(origin: string): Promise<Blob | null> {
  const manifestCandidates = [`${origin}/manifest.json`, `${origin}/manifest.webmanifest`];
  for (const manifestUrl of manifestCandidates) {
    try {
      const res = await fetchWithTimeout(manifestUrl);
      if (!res.ok) continue;
      const json = (await res.json()) as {
        icons?: Array<{ src?: string; sizes?: string; type?: string }>;
      };
      if (!Array.isArray(json.icons) || json.icons.length === 0) continue;

      const sorted = [...json.icons]
        .filter((icon) => typeof icon.src === "string" && icon.src.length > 0)
        .sort((a, b) => {
          const sizeA = parseInt(a.sizes?.split("x")[0] ?? "0", 10) || 0;
          const sizeB = parseInt(b.sizes?.split("x")[0] ?? "0", 10) || 0;
          return sizeB - sizeA;
        });

      for (const icon of sorted.slice(0, 3)) {
        if (!icon.src) continue;
        const resolvedUrl = new URL(icon.src, manifestUrl).toString();
        const blob = await fetchImageBlob(resolvedUrl);
        if (blob) return blob;
      }
    } catch {
      // Cross-origin manifest blocked or absent; continue chain.
    }
  }
  return null;
}

export function getThirdPartyFaviconUrl(hostname: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`;
}

/**
 * Fallback chain per PRD 4.2:
 * 1. Target origin's manifest.json icons (if reachable & CORS-allowed)
 * 2. /apple-touch-icon.png or /favicon.ico on target origin
 * 3. Third-party favicon service (only when explicitly enabled by user)
 * 4. Monogram fallback (handled by UI when both blob & fallbackUrl are null)
 */
export async function fetchAppIcon(
  targetUrl: string,
  allowThirdPartyFavicon: boolean
): Promise<IconFetchResult> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return { blob: null, fallbackUrl: null };
  }

  const origin = parsed.origin;

  // 1. manifest.json on origin
  const manifestBlob = await tryManifestIcon(origin);
  if (manifestBlob) {
    return { blob: manifestBlob, fallbackUrl: null };
  }

  // 2. /apple-touch-icon.png and /favicon.ico on target origin
  const directCandidates = [
    `${origin}/apple-touch-icon.png`,
    `${origin}/favicon.ico`,
  ];
  for (const candidate of directCandidates) {
    const blob = await fetchImageBlob(candidate);
    if (blob) {
      return { blob, fallbackUrl: null };
    }
  }

  // 3. Optional third-party favicon service
  if (allowThirdPartyFavicon) {
    const serviceUrl = getThirdPartyFaviconUrl(parsed.hostname);
    const blob = await fetchImageBlob(serviceUrl);
    if (blob) {
      return { blob, fallbackUrl: null };
    }
    // If CORS prevents reading bytes as a Blob, allow <img> fallback URL when online
    return { blob: null, fallbackUrl: serviceUrl };
  }

  // 4. Monogram
  return { blob: null, fallbackUrl: null };
}

export async function sanitizeUploadedIcon(file: File): Promise<Blob> {
  const lower = file.name.toLowerCase();
  const isSvg = file.type === "image/svg+xml" || lower.endsWith(".svg");
  if (!isSvg) {
    return file;
  }

  const rawText = await file.text();
  // Strip potentially dangerous elements/attributes in SVG
  const cleaned = rawText
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");

  return new Blob([cleaned], { type: "image/svg+xml" });
}
