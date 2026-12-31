import { cloudEnabled } from "@/server/cloud-config";
import { TimerProvider } from "@/features/timer/controller";
import { SessionActions } from "@/features/sessions/actions";
import { StudyProvider } from "@/providers/study-provider";
import { GeistSans } from "geist/font/sans";
import { Shell } from "@/components/layout/shell";
import { PwaProvider } from "@/features/pwa/provider";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "@/features/sessions/sessions.css";

const host =
  process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL
    : process.env.VERCEL_URL;

export const viewport: Viewport = { themeColor: "#0b0d10" };
export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.SITE_URL ||
      (host ? `https://${host}` : "http://localhost:3000"),
  ),
  title: "Semigap Study Tracker",
  other: { "semigap-shell": "public-v1" },
  icons: { apple: "/semigap-180.png" },
  appleWebApp: { capable: true, title: "Semigap", statusBarStyle: "black" },
  description: "Catat waktu belajar dan pantau progres mingguanmu.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className={GeistSans.className}>
        <PwaProvider>
          <StudyProvider enabled={cloudEnabled()}>
            <TimerProvider>
              <SessionActions>
                <Shell>{children}</Shell>
              </SessionActions>
            </TimerProvider>
          </StudyProvider>
        </PwaProvider>
      </body>
    </html>
  );
}
