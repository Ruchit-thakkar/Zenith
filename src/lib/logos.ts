import type { LogoVariant } from "@/types/zenith";

export const LOGO_ASSETS: Record<
  LogoVariant,
  { src: string; label: string; description: string }
> = {
  vector: {
    src: "/logos/zenith-logo-1.jpg",
    label: "Eclipse",
    description: "Minimal vector rings",
  },
  cosmic: {
    src: "/logos/zenith-logo-2.jpg",
    label: "Singularity",
    description: "Luminous accretion glow",
  },
};

export function getNextLogoVariant(current: LogoVariant): LogoVariant {
  return current === "vector" ? "cosmic" : "vector";
}
