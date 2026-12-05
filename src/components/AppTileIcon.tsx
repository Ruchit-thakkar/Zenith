"use client";

import React, { useEffect, useState } from "react";
import type { AppRecord } from "@/types/zenith";

interface AppTileIconProps {
  app: Pick<AppRecord, "name" | "iconBlob" | "iconFallbackUrl">;
  allowThirdPartyFallback?: boolean;
  sizeClass?: string;
}

export function AppTileIcon({
  app,
  allowThirdPartyFallback = false,
  sizeClass = "w-full h-full",
}: AppTileIconProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [remoteFailed, setRemoteFailed] = useState(false);

  useEffect(() => {
    setRemoteFailed(false);
    if (!app.iconBlob) {
      setBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(app.iconBlob);
    setBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [app.iconBlob]);

  const src =
    blobUrl ??
    (allowThirdPartyFallback && !remoteFailed && app.iconFallbackUrl
      ? app.iconFallbackUrl
      : null);

  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        onError={() => {
          if (src === blobUrl) {
            setBlobUrl(null);
          } else {
            setRemoteFailed(true);
          }
        }}
        className={`${sizeClass} object-contain select-none pointer-events-none`}
      />
    );
  }

  const initial = app.name.trim().charAt(0).toUpperCase() || "Z";

  return (
    <span
      aria-hidden="true"
      className="select-none font-semibold text-[28px] leading-none text-[var(--text-primary)]"
    >
      {initial}
    </span>
  );
}
