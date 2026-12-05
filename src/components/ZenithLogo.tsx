"use client";

import React from "react";
import { LOGO_ASSETS } from "@/lib/logos";
import type { LogoVariant } from "@/types/zenith";

interface ZenithLogoProps {
  size?: number;
  variant?: LogoVariant;
  className?: string;
}

export function ZenithLogo({
  size = 32,
  variant = "vector",
  className = "",
}: ZenithLogoProps) {
  const asset = LOGO_ASSETS[variant] ?? LOGO_ASSETS.vector;

  return (
    <span
      style={{ width: size, height: size }}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] bg-[#0A0A0A] ${className}`}
      aria-hidden="true"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={asset.src}
        alt=""
        width={size}
        height={size}
        draggable={false}
        className="h-full w-full object-cover scale-110 select-none pointer-events-none"
      />
    </span>
  );
}
