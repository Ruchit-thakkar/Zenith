import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { AppShell } from "@/components/AppShell";
import { ZenithProvider } from "@/components/ZenithProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zenith",
  description: "A minimalist, clutter-free personal web-app launcher.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0A0A0A",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Reading headers opts into dynamic rendering so Next.js attaches per-request CSP nonces
  await headers();

  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ZenithProvider>
          <AppShell>{children}</AppShell>
        </ZenithProvider>
      </body>
    </html>
  );
}
