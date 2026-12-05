"use client";

import React, { useEffect, useState } from "react";
import { getThirdPartyFaviconUrl } from "@/lib/icons";
import type { AppRecord } from "@/types/zenith";

interface AppTileIconProps {
  app: Pick<AppRecord, "name" | "iconUrl"> & { url?: string };
  allowThirdPartyFallback?: boolean;
}

export function AppTileIcon({
  app,
  allowThirdPartyFallback = true,
}: AppTileIconProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const fallbackFavicon =
    !app.iconUrl && allowThirdPartyFallback && app.url
      ? getThirdPartyFaviconUrl(app.url)
      : null;

  const effectiveSrc = app.iconUrl ?? fallbackFavicon;

  useEffect(() => {
    setImageFailed(false);
  }, [effectiveSrc]);

  const isThirdParty =
    effectiveSrc?.startsWith("https://www.google.com/s2/favicons") ?? false;
  const canRenderUrl =
    Boolean(effectiveSrc) &&
    !imageFailed &&
    (!isThirdParty || allowThirdPartyFallback);

  if (canRenderUrl && effectiveSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={effectiveSrc}
        alt=""
        aria-hidden="true"
        draggable={false}
        onError={() => setImageFailed(true)}
        className="w-full h-full object-cover scale-105 block select-none pointer-events-none"
      />
    );
  }

  const initial = app.name.trim().charAt(0).toUpperCase() || "Z";

  return (
    <span
      aria-hidden="true"
      className="select-none font-semibold text-[24px] leading-none text-[var(--accent-label)] uppercase"
    >
      {initial}
    </span>
  );
}
