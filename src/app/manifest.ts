import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Semigap Study Tracker",
    short_name: "Semigap",
    description: "Catat sesi fokus dan pantau target belajarmu.",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0b0d10",
    theme_color: "#0b0d10",
    icons: [
      { src: "/semigap-192.png", sizes: "192x192", type: "image/png" },
      { src: "/semigap-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/semigap-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Mulai fokus", url: "/focus" },
      { name: "Jadwal belajar", url: "/schedule" },
      { name: "Ringkasan", url: "/" },
    ],
  };
}
