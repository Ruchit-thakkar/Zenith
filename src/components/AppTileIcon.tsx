"use client";

import React, { useEffect, useState } from "react";
import type { AppRecord } from "@/types/zenith";

interface AppTileIconProps {
  app: Pick<AppRecord, "name" | "iconUrl">;
  allowThirdPartyFallback?: boolean;
}

export function AppTileIcon({
  app,
  allowThirdPartyFallback = true,
}: AppTileIconProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [app.iconUrl]);

  const isThirdParty =
    app.iconUrl?.startsWith("https://www.google.com/s2/favicons") ?? false;
  const canRenderUrl =
    Boolean(app.iconUrl) &&
    !imageFailed &&
    (!isThirdParty || allowThirdPartyFallback);

  if (canRenderUrl && app.iconUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={app.iconUrl}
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
