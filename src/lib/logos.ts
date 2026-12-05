import type { LogoVariant } from "@/types/zenith";

export const LOGO_ASSETS: Record<
  LogoVariant,
  {
    src: string;
    faviconSrc: string;
    appleTouchIcon: string;
    manifestPath: string;
    label: string;
    description: string;
  }
> = {
  vector: {
    src: "/logos/zenith-logo-1.jpg",
    faviconSrc: "/icons/eclipse-192.png",
    appleTouchIcon: "/icons/eclipse-apple-180.png",
    manifestPath: "/manifest-eclipse.json",
    label: "Eclipse",
    description: "Minimal vector rings",
  },
  cosmic: {
    src: "/logos/zenith-logo-2.jpg",
    faviconSrc: "/icons/singularity-192.png",
    appleTouchIcon: "/icons/singularity-apple-180.png",
    manifestPath: "/manifest-singularity.json",
    label: "Singularity",
    description: "Luminous accretion glow",
  },
};

export function getNextLogoVariant(current: LogoVariant): LogoVariant {
  return current === "vector" ? "cosmic" : "vector";
}
