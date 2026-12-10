import type { Metadata, Viewport } from "next";

import { ServiceWorkerRegistrar } from "@/components/site/service-worker";

import { mukta, tiro } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Chitrakaari", template: "%s · Chitrakaari" },
  description: "Paint a folk-art portrait of someone you love and send it as a gift.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  applicationName: "Chitrakaari",
  appleWebApp: { capable: true, title: "Chitrakaari", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#a33a22",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${mukta.variable} ${tiro.variable} h-full`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
        >
          Skip to content
        </a>
        {children}
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
