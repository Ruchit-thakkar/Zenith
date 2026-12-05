import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { AppShell } from "@/components/AppShell";
import { ServiceWorkerManager } from "@/components/ServiceWorkerManager";
import { ZenithProvider } from "@/components/ZenithProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zenith",
  description: "A minimalist, clutter-free personal web-app launcher.",
  manifest: "/manifest-eclipse.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Zenith",
  },
  icons: {
    icon: [
      { url: "/icons/eclipse-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/eclipse-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/eclipse-apple-180.png", sizes: "180x180", type: "image/png" },
    ],
  },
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
          <ServiceWorkerManager />
        </ZenithProvider>
      </body>
    </html>
  );
}
