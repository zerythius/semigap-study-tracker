"use client";
import { preload } from "react-dom";
import { useStudy } from "@/providers/study-provider";
import { Dashboard } from "@/features/dashboard/dashboard";

export default function Home() {
  preload("/ridge.svg", { as: "image", fetchPriority: "high" });
  const state = useStudy();
  if (state.status === "loading")
    return <p role="status">Memuat catatan belajar…</p>;
  if (state.status === "error")
    return (
      <section role="alert">
        <h1>Catatan tidak dapat dibaca</h1>
        <p>
          Data di browser tidak diubah. Periksa izin penyimpanan atau simpan
          salinan sebelum memulihkan data.
        </p>
        {state.raw !== undefined && (
          <a
            className="back"
            download="semigap-recovery.json"
            href={
              "data:application/json;charset=utf-8," +
              encodeURIComponent(state.raw)
            }
          >
            Unduh salinan asli
          </a>
        )}
      </section>
    );
  return <Dashboard data={state.data} commit={state.commit} />;
}
