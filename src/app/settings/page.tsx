"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useZenith } from "@/components/ZenithProvider";

export default function SettingsRedirectPage() {
  const router = useRouter();
  const { authReady, user } = useZenith();

  useEffect(() => {
    if (!authReady) return;
    router.replace(user ? "/admin/dashboard" : "/admin/login");
  }, [authReady, user, router]);

  return null;
}
