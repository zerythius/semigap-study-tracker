import { useEffect, useState } from "react";
import {
  Cloud,
  Download,
  Files,
  History,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { z } from "zod";

import {
  cleanMaterialName,
  materialSlots,
  maxMaterial,
} from "../../domain/material";

const metadata = z.object({
  manual: z.iso.datetime().nullable(),
  automatic: z.iso.datetime().nullable(),
  receipts: z.boolean(),
});
type BackupKind = "manual" | "automatic";
const backupAction = (kind: BackupKind) =>
  kind === "manual" ? "download" : "download&source=automatic";
const formatDate = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});
const item = z.object({ id: z.uuid(), name: z.string() });
type Material = z.infer<typeof item>;
async function request(profile: string, action: string, file?: File) {
  const response = await fetch("/api/files?action=" + action, {
    method: "POST",
    headers: {
      "X-Semigap": "1",
      "X-Profile": profile,
      ...(file ? { "X-File-Name": encodeURIComponent(file.name) } : {}),
    },
    body: file,
    redirect: "error",
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok)
    throw new Error(
      response.status === 404
        ? "Cadangan atau materi belum tersedia."
        : response.status === 409
          ? "Slot penuh atau sedang digunakan. Muat ulang daftar."
          : response.status === 413
            ? "Ukuran maksimum 3 MB."
            : response.status === 400
              ? "Periksa nama dan isi berkas. Gunakan PDF, JPEG, atau PNG yang utuh."
              : "Permintaan gagal. Periksa koneksi dan coba lagi.",
    );
  return response;
}
export function Materials({
  profile,
  preview,
  timerActive,
}: {
  profile: string;
  preview: (file: File) => Promise<void>;
  timerActive: boolean;
}) {
  const [copies, setCopies] = useState<z.infer<typeof metadata>>();
  const [reload, setReload] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const [files, setFiles] = useState<Material[]>([]);
  const [notify, setNotify] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void request(profile, "backups")
      .then((r) => r.json())
      .then((data) => {
        if (active) {
          setCopies(metadata.parse(data));
          setUnavailable(false);
        }
      })
      .catch(() => {
        if (active) setUnavailable(true);
      });
    void request(profile, "list")
      .then((r) => r.json())
      .then((data) => {
        if (active) setFiles(item.array().parse(data.files));
      })
      .catch(() => {
        if (active)
          setError(
            "Daftar materi belum tersedia. Muat ulang untuk mencoba lagi.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profile, reload]);
  async function run(job: () => Promise<string>) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      setMessage(await job());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    const res = await request(profile, "backup&notify=" + Number(notify));
    const { sent } = await res.json();
    setLoading(true);
    setReload((n) => n + 1);
    return (
      "Cadangan tersimpan." +
      (notify
        ? sent
          ? " Email konfirmasi dikirim."
          : " Email tidak dikirim. Periksa verifikasi email atau coba lagi dalam satu jam."
        : "")
    );
  }
  async function download(file?: Material, kind: BackupKind = "manual") {
    const r = await request(
      profile,
      file ? "download&id=" + file.id : backupAction(kind),
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await r.blob());
    link.download = file?.name ?? "semigap-" + kind + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    return "Unduhan dimulai.";
  }
  async function restore(kind: BackupKind) {
    const response = await request(profile, backupAction(kind));
    await preview(
      new File([await response.blob()], "semigap-" + kind + ".json", {
        type: "application/json",
      }),
    );
    return "";
  }
  function refresh() {
    setMessage("");
    setError("");
    setLoading(true);
    setReload((n) => n + 1);
  }
  return (
    <section className="panel private-storage" aria-busy={busy}>
      <div className="settings-title">
        <h2>
          <Cloud aria-hidden />
          Cadangan privat
        </h2>
        <button
          disabled={busy || loading}
          onClick={refresh}
          aria-label="Perbarui daftar cadangan dan materi"
        >
          <RefreshCw aria-hidden />
        </button>
      </div>
      <p>
        Cadangan otomatis dibuat saat perubahan pertama tersimpan setelah 24
        jam. Cadangan manual disimpan terpisah.
      </p>
      {unavailable && (
        <p role="alert">
          Status cadangan belum tersedia. Coba perbarui daftar.
        </p>
      )}
      {!unavailable && !copies && <p>Memeriksa cadangan…</p>}
      {copies &&
        (["automatic", "manual"] as const).map((kind) => {
          const name = kind === "automatic" ? "Otomatis" : "Manual";
          const time = copies[kind];
          return (
            <div key={kind} className="storage-row">
              <div>
                <strong>{name}</strong>
                <small>
                  {time ? (
                    <time dateTime={time}>
                      {formatDate.format(new Date(time))}
                    </time>
                  ) : (
                    "Belum ada cadangan"
                  )}
                </small>
              </div>
              {time && (
                <>
                  <button
                    disabled={busy}
                    aria-label={"Unduh cadangan " + name}
                    onClick={() => void run(() => download(undefined, kind))}
                  >
                    <Download aria-hidden />
                  </button>
                  <button
                    className="plain"
                    aria-label={"Pulihkan cadangan " + name}
                    disabled={busy || timerActive}
                    onClick={() => void run(() => restore(kind))}
                  >
                    <History aria-hidden />
                    Pulihkan
                  </button>
                </>
              )}
            </div>
          );
        })}
      {timerActive && <p>Selesaikan timer sebelum memulihkan data.</p>}
      {copies?.receipts && (
        <label className="check">
          <input
            type="checkbox"
            checked={notify}
            onChange={(e) => setNotify(e.target.checked)}
          />
          Kirim konfirmasi ke email terverifikasi
        </label>
      )}
      <div className="backup-buttons">
        <button disabled={busy || loading} onClick={() => void run(save)}>
          Simpan cadangan manual
        </button>
      </div>
      <p role="status">{busy ? "Memproses…" : message}</p>
      {error && <p role="alert">{error}</p>}
      <div className="settings-title mt-6">
        <h2>
          <Files aria-hidden />
          Materi belajar
        </h2>
        <small>
          {loading ? "Memuat…" : files.length + " / " + materialSlots}
        </small>
      </div>
      <p>
        PDF, PNG, atau JPEG hingga 3 MB per berkas. Materi tetap terpisah saat
        cadangan dipulihkan.
      </p>
      <label>
        Tambah materi
        <input
          type="file"
          disabled={loading || busy || files.length >= materialSlots}
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f)
              void run(async () => {
                if (!f.size || !cleanMaterialName(f.name))
                  throw Error(
                    "Pilih berkas PDF, PNG, atau JPEG yang tidak kosong dengan nama sederhana.",
                  );
                if (f.size > maxMaterial) throw Error("Ukuran maksimum 3 MB.");
                const created = item.parse(
                  await (await request(profile, "upload", f)).json(),
                );
                setFiles((items) => [created, ...items]);
                return "Materi tersimpan.";
              });
          }}
        />
      </label>
      {files.map((file) => (
        <div className="storage-row" key={file.id}>
          <p>{file.name}</p>
          <>
            <button
              disabled={busy}
              aria-label={"Unduh " + file.name}
              onClick={() => void run(() => download(file))}
            >
              <Download aria-hidden />
            </button>
            <button
              disabled={busy || loading}
              aria-label={"Hapus " + file.name}
              onClick={() => {
                if (confirm("Hapus permanen " + file.name + "?"))
                  void run(async () => {
                    await request(profile, "remove&id=" + file.id);
                    setFiles((items) => items.filter((i) => i.id !== file.id));
                    return "Materi dihapus.";
                  });
              }}
            >
              <Trash2 aria-hidden />
            </button>
          </>
        </div>
      ))}
    </section>
  );
}
