"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useZenith } from "@/components/ZenithProvider";

export default function SettingsRedirectPage() {
  const router = useRouter();
  const { openSettings } = useZenith();

  useEffect(() => {
    openSettings();
    router.replace("/");
  }, [openSettings, router]);

  return null;
}
