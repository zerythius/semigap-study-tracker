import { Materials } from "./materials";
import { useAccount } from "../../providers/account";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Database, Download, Upload } from "lucide-react";
import type { Ready } from "@/providers/study-provider";
import { exportBackup, importBackup } from "@/storage/backup";
import type { StudyData } from "@/domain/study";
import { SettingsError, requireActiveCategory } from "./model";

function download(data: StudyData) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([exportBackup(data)], { type: "application/json" }),
  );
  link.href = url;
  link.download =
    "semigap-" + new Date().toISOString().replaceAll(":", "-") + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function Backup({ state }: { state: Ready }) {
  const { account } = useAccount();
  const place = account ? "di akun @" + account.username : "di browser ini";
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<{
    preview: StudyData;
    expected: StudyData;
    name: string;
  } | null>(null);
  const [error, setError] = useState("");
  const { data } = state;
  async function read(file: File) {
    setError("");
    try {
      const preview = importBackup(await file.text());
      requireActiveCategory(preview.categories);
      setPending({ preview, expected: data, name: file.name });
      dialog.current?.showModal();
    } catch {
      setError(
        "Berkas tidak valid. Pilih JSON dari CLI atau Semigap v2. Data saat ini tetap utuh.",
      );
    }
  }
  async function replace() {
    if (!pending) return;
    try {
      await state.commit({ kind: "settings", action: "import", ...pending });
      dialog.current?.close();
      router.replace("/");
    } catch (e) {
      setError(
        e instanceof SettingsError
          ? e.message
          : "Impor gagal. Periksa penyimpanan dan coba lagi.",
      );
    }
  }
  return (
    <>
      {account &&
        process.env.NEXT_PUBLIC_SEMIGAP_PLATFORM === "managed" &&
        process.env.NEXT_PUBLIC_SEMIGAP_R2 === "enabled" && (
          <Materials
            key={account.id}
            profile={account.id}
            preview={read}
            timerActive={!!data.activeTimer}
          />
        )}
      <section className="panel">
        <h2>
          <Database />
          Cadangan data
        </h2>
        <p>
          {data.sessions.length} sesi dan {data.schedules.length} jadwal
          tersimpan
          {place}. Unduh salinan sebelum mengimpor data.
        </p>
        <div className="backup-buttons">
          <button onClick={() => download(data)}>
            <Download />
            Ekspor JSON
          </button>
          <input
            ref={input}
            hidden
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void read(file);
            }}
          />
          <button
            disabled={!!data.activeTimer}
            onClick={() => input.current?.click()}
          >
            <Upload />
            Impor JSON
          </button>
        </div>
        {data.activeTimer && (
          <p>Selesaikan atau batalkan timer untuk mengimpor.</p>
        )}
        {!pending && error && <p role="alert">{error}</p>}
        <dialog
          ref={dialog}
          aria-labelledby="import-title"
          onClose={() => {
            setPending(null);
            setError("");
          }}
        >
          <h2 id="import-title">Ganti data {place}?</h2>
          {pending && (
            <>
              <p>
                {pending.name} · {pending.preview.sessions.length} sesi ·{" "}
                {pending.preview.schedules.length} jadwal ·{" "}
                {pending.preview.categories.length} kategori
              </p>
              <p>
                Impor akan mengganti {pending.expected.sessions.length} sesi
                lama, jadwal, kategori, target, dan pengaturan. Tindakan ini
                tidak bisa diurungkan.
              </p>
              {pending.preview.activeTimer && (
                <p>
                  Cadangan berisi timer. Timer akan dipulihkan dan sesi yang
                  sudah berakhir dapat langsung tercatat.
                </p>
              )}
              <button className="plain" onClick={() => download(data)}>
                <Download />
                Unduh data saat ini
              </button>
              {error && <p role="alert">{error}</p>}
              <div className="backup-buttons">
                <button onClick={() => dialog.current?.close()}>Batal</button>
                <button className="replace" onClick={replace}>
                  Ganti data
                </button>
              </div>
            </>
          )}
        </dialog>
      </section>
    </>
  );
}
