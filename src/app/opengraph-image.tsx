import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const alt = "Semigap Study Tracker — Catat sesi, pantau progres, capai target mingguan.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{
      display: "flex", flexDirection: "column", width: "100%", height: "100%",
      background: "#101610", color: "#f4faee", padding: 80, justifyContent: "center",
    }}>
      <div style={{ display: "flex", alignItems: "flex-end", marginBottom: 50 }}>
        {[48, 78, 108].map(height => (
          <div key={height} style={{
            height, width: 30, marginRight: 16, background: "#bcf86b",
            transform: "rotate(10deg)", transformOrigin: "bottom left",
          }} />
        ))}
      </div>
      <div style={{ fontSize: 94, letterSpacing: -4 }}>Semigap Study Tracker</div>
      <div style={{ fontSize: 38, color: "#bcf86b", marginTop: 26 }}>
        Catat sesi, pantau progres, capai target mingguan.
      </div>
    </div>,
    size,
  );
}
