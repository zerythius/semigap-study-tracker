import {
  Cloud,
  CloudCheck,
  ArrowUpFromLine,
  RefreshCw,
  LogOut,
} from "lucide-react";
import { useRef, useState } from "react";
import { changeAccount, useAccount } from "../../providers/account";
import { credentials } from "../../domain/cloud";
import type { StudyData } from "../../domain/study";
import type { Ready } from "../../providers/study-provider";
import { LocalStorageRepository } from "../../storage/local-storage";
import { CloudError } from "../../storage/cloud";

type Dialog = "login" | "register" | "copy" | "logout";
const titles = {
  login: "Masuk",
  register: "Buat akun",
  copy: "Salin ke akun",
  logout: "Keluar",
};
function message(error: unknown) {
  if (error instanceof CloudError) {
    if (error.status === 429)
      return "Terlalu banyak percobaan. Coba lagi dalam 15 menit.";
    if (error.status === 401) return "Nama pengguna atau kata sandi salah.";
    if (error.status === 409) return "Nama pengguna sudah dipakai.";
    if (error.status === 413) return "Data melebihi batas akun 800 KB.";
  }
  return "Permintaan gagal. Periksa koneksi dan coba lagi.";
}
export function AccountPanel({ state }: { state?: Ready }) {
  const { account, enabled, empty, refresh, warning } = useAccount();
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<Dialog>("login");
  const [copy, setCopy] = useState<{
    preview: StudyData;
    expected: StudyData;
  }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  if (!enabled) return null;
  async function show(next: Dialog) {
    setError("");
    if (next === "copy") {
      if (!state) return;
      try {
        const preview = await new LocalStorageRepository().load();
        if (!preview) return setError("Belum ada data lokal di browser ini.");
        if (preview.activeTimer)
          return setError(
            "Keluar dari akun dan selesaikan timer lokal terlebih dahulu.",
          );
        setCopy({ preview, expected: state.data });
      } catch {
        return setError(
          "Data lokal tidak dapat dibaca. Periksa cadangan perangkat.",
        );
      }
    }
    setMode(next);
    setOpen(true);
    ref.current?.showModal();
  }
  async function submit(fields: FormData) {
    setError("");
    setBusy(true);
    try {
      if (mode === "copy") {
        if (!state || !copy || !empty || state.data !== copy.expected)
          return setError(
            "Akun sudah berubah. Batalkan dan periksa data terbaru.",
          );
        const current = await new LocalStorageRepository().load();
        if (JSON.stringify(current) !== JSON.stringify(copy.preview))
          return setError("Data lokal berubah. Batalkan dan periksa ulang.");
        await state.commit({ kind: "settings", action: "import", ...copy });
      } else if (mode === "logout" && account) {
        await changeAccount({ action: "logout", id: account.id });
      } else {
        const input = credentials.safeParse({
          action: mode,
          username: fields.get("username"),
          password: fields.get("password"),
        });
        if (!input.success)
          return setError(
            "Gunakan 3–32 huruf Latin, angka, atau garis bawah untuk nama dan 12–128 karakter untuk kata sandi.",
          );
        await changeAccount(input.data);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel account-panel" aria-label="Akun dan sinkronisasi">
      <div className="account-summary">
        <span className="cloud-symbol">
          {account ? <CloudCheck /> : <Cloud />}
        </span>
        <div>
          <h2>
            {account ? "@" + account.username : "Belajar lintas perangkat"}
          </h2>
          <p>
            {account
              ? warning
                ? "Periksa sinkronisasi akun."
                : "Perubahan tersimpan di akun. Data lokal tetap terpisah."
              : "Masuk untuk membuka sesi, jadwal, dan target di perangkat lain."}
          </p>
        </div>
      </div>
      <div className="backup-buttons">
        {account ? (
          <>
            {empty && (
              <button className="accent" onClick={() => show("copy")}>
                <ArrowUpFromLine />
                Salin data lokal
              </button>
            )}
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await refresh?.();
                } finally {
                  setBusy(false);
                }
              }}
            >
              <RefreshCw className={busy ? "spinning" : ""} />
              Perbarui
            </button>
            <button onClick={() => show("logout")}>
              <LogOut />
              Keluar
            </button>
          </>
        ) : (
          <>
            <button className="accent" onClick={() => show("login")}>
              Masuk
            </button>
            <button onClick={() => show("register")}>Buat akun</button>
          </>
        )}
      </div>
      {!open && error && <p role="alert">{error}</p>}
      <dialog
        ref={ref}
        aria-labelledby="account-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => {
          setOpen(false);
          setError("");
          setCopy(undefined);
        }}
      >
        <form
          key={mode + String(open)}
          onSubmit={(e) => {
            e.preventDefault();
            void submit(new FormData(e.currentTarget));
          }}
        >
          <h2 id="account-title">
            <Cloud />
            {titles[mode]}
          </h2>
          {mode === "copy" && copy ? (
            <>
              <p>
                Salin {copy.preview.sessions.length} sesi,{" "}
                {copy.preview.schedules.length} jadwal,{" "}
                {copy.preview.categories.length} kategori, target, dan
                pengaturan ke @{account?.username}?
              </p>
              <p>
                Data asli tetap di perangkat ini. Setelah disalin, perubahan
                pada akun dan perangkat disimpan terpisah.
              </p>
            </>
          ) : mode === "logout" ? (
            <p>
              Keluar dari @{account?.username} di browser ini dan kembali ke
              data lokal?
            </p>
          ) : (
            <>
              <p>
                {mode === "register"
                  ? "Simpan kata sandi di pengelola sandi. Pemulihan akun belum tersedia."
                  : "Data lokal tetap di perangkat ini sampai kamu memilih untuk menyalinnya."}
              </p>
              <label>
                Nama pengguna
                <input
                  autoComplete="username"
                  name="username"
                  required
                  minLength={3}
                  maxLength={32}
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </label>
              {mode === "register" && (
                <small>3–32 huruf Latin, angka, atau garis bawah.</small>
              )}
              <label>
                Kata sandi
                <input
                  type="password"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  name="password"
                  required
                  minLength={12}
                  maxLength={128}
                />
              </label>
              <small>12–128 karakter.</small>
            </>
          )}
          {open && error && <p role="alert">{error}</p>}
          <div className="backup-buttons">
            <button
              type="button"
              disabled={busy}
              onClick={() => ref.current?.close()}
            >
              Batal
            </button>
            <button type="submit" className="accent" disabled={busy}>
              {busy ? "Memproses…" : titles[mode]}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
