"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthScreen } from "@/components/AuthScreen";
import { LockScreen } from "@/components/LockScreen";
import { ZenithLogo } from "@/components/ZenithLogo";
import { useZenith } from "@/components/ZenithProvider";

export default function AdminLoginPage() {
  const router = useRouter();
  const { mounted, authReady, authError, user, isLocked, settings } = useZenith();

  useEffect(() => {
    if (!mounted || !authReady) return;
    if (user && !isLocked) {
      router.replace("/admin/dashboard");
    }
  }, [mounted, authReady, user, isLocked, router]);

  if (!mounted || !authReady) {
    return (
      <div className="min-h-dvh w-full flex items-center justify-center bg-[var(--bg)]">
        <ZenithLogo size={44} />
      </div>
    );
  }

  if (!user) {
    return <AuthScreen initialError={authError} />;
  }

  if (isLocked) {
    return <LockScreen />;
  }

  return (
    <div className="min-h-dvh w-full flex items-center justify-center bg-[var(--bg)]">
      <ZenithLogo size={44} variant={settings.logoVariant} />
    </div>
  );
}
