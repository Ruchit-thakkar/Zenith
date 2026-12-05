"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ZenithLogo } from "@/components/ZenithLogo";
import { useZenith } from "@/components/ZenithProvider";

export default function AdminRootPage() {
  const router = useRouter();
  const { mounted, authReady, user, isLocked } = useZenith();

  useEffect(() => {
    if (!mounted || !authReady) return;
    if (user && !isLocked) {
      router.replace("/admin/dashboard");
    } else {
      router.replace("/admin/login");
    }
  }, [mounted, authReady, user, isLocked, router]);

  return (
    <div className="min-h-dvh w-full flex items-center justify-center bg-[var(--bg)]">
      <ZenithLogo size={44} />
    </div>
  );
}
