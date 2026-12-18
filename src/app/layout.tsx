import { TimerProvider } from "@/features/timer/controller";
import { SessionActions } from "@/features/sessions/actions";
import { StudyProvider } from "@/providers/study-provider";
import { GeistSans } from "geist/font/sans";
import { Shell } from "@/components/layout/shell";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "@/features/sessions/sessions.css";

export const metadata: Metadata = {
  title: "Semigap Study Tracker",
  description: "Catat waktu belajar dan pantau progres mingguanmu.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className={GeistSans.className}>
        <StudyProvider>
          <TimerProvider>
            <SessionActions>
              <Shell>{children}</Shell>
            </SessionActions>
          </TimerProvider>
        </StudyProvider>
      </body>
    </html>
  );
}
