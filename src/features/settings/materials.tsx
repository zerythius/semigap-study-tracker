import { useEffect, useState } from "react";
import { z } from "zod";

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
          : response.status === 400
            ? "Gunakan PDF, JPEG, atau PNG dengan nama berkas sederhana."
            : "Permintaan gagal. Periksa koneksi dan coba lagi.",
    );
  return response;
}
export function Materials({ profile }: { profile: string }) {
  const [files, setFiles] = useState<Material[]>([]);
  const [notify, setNotify] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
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
  }, [profile]);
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
    return (
      "Cadangan tersimpan." +
      (notify
        ? sent
          ? " Email konfirmasi dikirim."
          : " Email tidak dikirim. Periksa verifikasi email atau coba lagi dalam satu jam."
        : "")
    );
  }
  async function download(file?: Material) {
    const r = await request(
      profile,
      "download" + (file ? "&id=" + file.id : ""),
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await r.blob());
    link.download = file?.name ?? "semigap-backup.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    return "Unduhan dimulai.";
  }
  return (
    <section className="panel">
      <h2>Cadangan privat</h2>
      <p>
        Simpan data akun terbaru ke R2. Cadangan ini mengganti salinan
        sebelumnya. Gunakan Impor JSON untuk memulihkan data.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={notify}
          onChange={(e) => setNotify(e.target.checked)}
        />
        Kirim konfirmasi ke email terverifikasi
      </label>
      <div className="backup-buttons">
        <button disabled={busy} onClick={() => void run(save)}>
          Simpan cadangan
        </button>
        <button disabled={busy} onClick={() => void run(() => download())}>
          Unduh JSON
        </button>
      </div>
      <h2 className="mt-6">Materi belajar</h2>
      <p>
        Lampiran disimpan terpisah dari JSON. Maksimal 20 berkas PDF, PNG, atau
        JPEG, masing-masing 3 MB.
      </p>
      <label>
        Tambah materi
        <input
          type="file"
          disabled={loading || busy || files.length >= 20}
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f)
              void run(async () => {
                if (f.size > 3000000) throw Error("Ukuran maksimum 3 MB.");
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
        <div key={file.id}>
          <p>{file.name}</p>
          <div className="backup-buttons">
            <button
              disabled={busy}
              aria-label={"Unduh " + file.name}
              onClick={() => void run(() => download(file))}
            >
              Unduh
            </button>
            <button
              disabled={busy}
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
              Hapus
            </button>
          </div>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      <p role="status">{busy ? "Memproses…" : message}</p>
    </section>
  );
}
