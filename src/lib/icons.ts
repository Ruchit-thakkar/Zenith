const FETCH_TIMEOUT_MS = 3500;

export function getThirdPartyFaviconUrl(hostname: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`;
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
 * Resolves the highest-resolution icon URL for an app:
 * 1. Target origin's manifest.json icons (if CORS-allowed)
 * 2. /apple-touch-icon.png on target origin (if CORS-allowed)
 * 3. High-resolution Google s2/favicons endpoint (sz=128) when third-party favicons are enabled
 * 4. null (monogram fallback)
 */
export async function resolveAppIconUrl(
  targetUrl: string,
  allowThirdPartyFavicon: boolean
): Promise<string | null> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return null;
  }

  const origin = parsed.origin;

  const manifestIcon = await tryManifestIconUrl(origin);
  if (manifestIcon) {
    return manifestIcon;
  }

  const appleTouch = `${origin}/apple-touch-icon.png`;
  if (await checkDirectImageReachable(appleTouch)) {
    return appleTouch;
  }

  if (allowThirdPartyFavicon) {
    return getThirdPartyFaviconUrl(parsed.hostname);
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
