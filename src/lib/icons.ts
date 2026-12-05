const FETCH_TIMEOUT_MS = 3500;

export function extractBaseOrigin(inputUrl: string): string | null {
  const trimmed = inputUrl.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getThirdPartyFaviconUrl(targetUrlOrOrigin: string): string {
  const origin = extractBaseOrigin(targetUrlOrOrigin) ?? targetUrlOrOrigin;
  return `https://www.google.com/s2/favicons?domain_url=${encodeURIComponent(origin)}&sz=128`;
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

async function tryManifestIconUrl(origin: string): Promise<string | null> {
  const manifestCandidates = [`${origin}/manifest.json`, `${origin}/manifest.webmanifest`];
  for (const manifestUrl of manifestCandidates) {
    try {
      const res = await fetchWithTimeout(manifestUrl);
      if (!res.ok) continue;
      const json = (await res.json()) as {
        icons?: Array<{ src?: string; sizes?: string }>;
      };
      if (!Array.isArray(json.icons) || json.icons.length === 0) continue;

      const sorted = [...json.icons]
        .filter((icon) => typeof icon.src === "string" && icon.src.length > 0)
        .sort((a, b) => {
          const sizeA = parseInt(a.sizes?.split("x")[0] ?? "0", 10) || 0;
          const sizeB = parseInt(b.sizes?.split("x")[0] ?? "0", 10) || 0;
          return sizeB - sizeA;
        });

      const best = sorted[0]?.src;
      if (best) {
        return new URL(best, manifestUrl).toString();
      }
    } catch {
      // Cross-origin manifest blocked or absent; continue chain.
    }
  }
  return null;
}

async function checkDirectImageReachable(url: string): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) return false;
    const ct = res.headers.get("content-type") ?? "";
    return ct === "" || ct.startsWith("image/") || ct.includes("icon");
  } catch {
    return false;
  }
}

/**
 * Resolves the highest-resolution icon URL using the extracted base origin
 * (never a deep-link path), keeping the full targetUrl untouched for launching:
 * 1. Base origin's manifest.json icons (if CORS-allowed)
 * 2. Base origin's /apple-touch-icon.png or /favicon.ico (if CORS-allowed)
 * 3. High-resolution Google s2/favicons endpoint (domain_url=origin, sz=128)
 * 4. null (monogram fallback)
 */
export async function resolveAppIconUrl(
  targetUrl: string,
  allowThirdPartyFavicon: boolean
): Promise<string | null> {
  const origin = extractBaseOrigin(targetUrl);
  if (!origin) {
    return null;
  }

  const manifestIcon = await tryManifestIconUrl(origin);
  if (manifestIcon) {
    return manifestIcon;
  }

  const directCandidates = [
    `${origin}/apple-touch-icon.png`,
    `${origin}/favicon.ico`,
  ];
  for (const candidate of directCandidates) {
    if (await checkDirectImageReachable(candidate)) {
      return candidate;
    }
  }

  if (allowThirdPartyFavicon) {
    return getThirdPartyFaviconUrl(origin);
  }

  return null;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read icon file."));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read icon file."));
    reader.readAsDataURL(blob);
  });
}

export async function sanitizeUploadedIconToDataUrl(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  const isSvg = file.type === "image/svg+xml" || lower.endsWith(".svg");
  if (!isSvg) {
    return readBlobAsDataUrl(file);
  }

  const rawText = await file.text();
  const cleaned = rawText
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");

  return readBlobAsDataUrl(new Blob([cleaned], { type: "image/svg+xml" }));
}
