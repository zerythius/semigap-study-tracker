import { StudyProvider } from "@/providers/study-provider";
import { GeistSans } from "geist/font/sans";
import { Shell } from "@/components/layout/shell";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Semigap Study Tracker",
  description: "Catat waktu belajar dan pantau progres mingguanmu.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className={GeistSans.className}>
        <StudyProvider>
          <Shell>{children}</Shell>
        </StudyProvider>
      </body>
    </html>
  );
}
