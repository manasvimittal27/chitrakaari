import type { Metadata, Viewport } from "next";

import { mukta, tiro } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Chitrakaari", template: "%s · Chitrakaari" },
  description: "Paint a folk-art portrait of someone you love and send it as a gift.",
};

export const viewport: Viewport = {
  themeColor: "#a33a22",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${mukta.variable} ${tiro.variable} h-full`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
