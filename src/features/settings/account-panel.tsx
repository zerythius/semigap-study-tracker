import { EmailPanel } from "./email-panel";
import {
  Cloud,
  CloudCheck,
  ArrowUpFromLine,
  RefreshCw,
  LogOut,
} from "lucide-react";
import { useRef, useState } from "react";
import { changeAccount, useAccount } from "../../providers/account";
import {
  credentials,
  passwordLimits,
  recovery,
  recoveryCode,
} from "../../domain/cloud";
import type { StudyData } from "../../domain/study";
import type { Ready } from "../../providers/study-provider";
import { LocalStorageRepository } from "../../storage/local-storage";
import { z } from "zod";
import { CloudError, request } from "../../storage/cloud";

const issuedCode = z.object({ code: recoveryCode, expires: z.int() });
type Dialog = keyof typeof titles;
const titles = {
  rotate: "Buat kode pemulihan",
  reset: "Atur ulang kata sandi",
  delete: "Hapus akun",
  login: "Masuk",
  register: "Buat akun",
  copy: "Salin ke akun",
  logout: "Keluar",
};
function message(error: unknown, mode: Dialog) {
  if (error instanceof CloudError) {
    if (error.status === 429)
      return "Terlalu banyak percobaan. Coba lagi dalam 15 menit.";
    if (error.status === 401) {
      if (mode === "reset")
        return "Periksa nama pengguna dan kode. Kode mungkin sudah dipakai atau kedaluwarsa.";
      if (mode === "delete" || mode === "rotate")
        return "Periksa data akun dan kata sandi. Jika sesi berakhir, masuk lagi.";
      return "Nama pengguna atau kata sandi salah.";
    }
    if (error.status === 409) return "Nama pengguna sudah dipakai.";
    if (error.status === 413) return "Data melebihi batas akun 800 KB.";
  }
  return "Permintaan gagal. Periksa koneksi dan coba lagi.";
}
export function AccountPanel({
  state,
  entry = false,
}: {
  state?: Ready;
  entry?: boolean;
}) {
  const { account, enabled, empty, refresh, warning } = useAccount();
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<Dialog>("login");
  const [copy, setCopy] = useState<{
    preview: StudyData;
    expected: StudyData;
  }>();
  const [issued, setIssued] = useState<z.infer<typeof issuedCode>>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  if (!enabled && !entry) return null;
  async function show(next: Dialog) {
    setError("");
    setNotice("");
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
      } else if (mode === "rotate" && account) {
        setIssued(
          issuedCode.parse(
            await request({
              action: "rotate",
              id: account.id,
              password: String(fields.get("password")),
            }),
          ),
        );
        return;
      } else if (mode === "delete" && account) {
        const username = String(fields.get("username")).trim();
        if (username !== account.username)
          return setError(
            "Ketik nama pengguna persis seperti yang ditampilkan.",
          );
        await changeAccount({
          action: "delete",
          id: account.id,
          username,
          password: String(fields.get("password")),
        });
      } else if (mode === "reset") {
        const input = recovery.safeParse({
          action: mode,
          username: fields.get("username"),
          code: fields.get("code"),
          password: fields.get("password"),
        });
        if (!input.success)
          return setError(
            "Periksa nama pengguna, kode 32 karakter, dan panjang kata sandi baru.",
          );
        await request(input.data);
        setNotice(
          "Kata sandi diperbarui. Semua perangkat telah keluar. Masuk lagi dan buat kode pemulihan baru.",
        );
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
            `Gunakan 3–32 huruf Latin, angka, atau garis bawah untuk nama dan ${passwordLimits.minLength}–${passwordLimits.maxLength} karakter untuk kata sandi.`,
          );
        await changeAccount(input.data);
      }
      if (entry && mode === "reset") setMode("login");
      ref.current?.close();
    } catch (e) {
      setError(message(e, mode));
    } finally {
      setBusy(false);
    }
  }
  if (entry) {
    const signup = mode === "register";
    const reset = mode === "reset";
    function switchTo(next: "login" | "register" | "reset") {
      setMode(next);
      setError("");
      setNotice("");
    }
    return (
      <section className="entry-card" aria-labelledby="entry-title">
        <h1 id="entry-title">
          {reset
            ? "Pulihkan akun"
            : signup
              ? "Buat akun Semigap"
              : "Masuk ke Semigap"}
        </h1>
        <p>
          {reset
            ? "Gunakan kode pemulihan yang kamu simpan. Perangkat lain akan keluar."
            : signup
              ? "Buat kode pemulihan di Pengaturan setelah mendaftar."
              : "Lanjutkan belajar dari perangkat mana pun."}
        </p>
        <div className="entry-tabs">
          <button
            disabled={busy}
            aria-pressed={!signup}
            onClick={() => switchTo("login")}
          >
            Masuk
          </button>
          <button
            disabled={busy}
            aria-pressed={signup}
            onClick={() => switchTo("register")}
          >
            Daftar
          </button>
        </div>
        <form
          key={mode}
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void submit(new FormData(e.currentTarget));
          }}
        >
          <AccountFields mode={mode} />
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          <button className="entry-submit" disabled={busy} type="submit">
            {busy
              ? "Memproses…"
              : mode === "login"
                ? "Masuk ke dashboard"
                : titles[mode]}
          </button>
        </form>
        {mode === "login" && (
          <>
            <button
              className="entry-reset"
              disabled={busy}
              onClick={() => switchTo("reset")}
            >
              Lupa kata sandi?
            </button>
            <EmailPanel />
          </>
        )}
      </section>
    );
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
      <div className="account-security">
        {account ? (
          <>
            <button onClick={() => show("rotate")}>Buat kode pemulihan</button>
            <button className="danger-link" onClick={() => show("delete")}>
              Hapus akun
            </button>
          </>
        ) : (
          <button onClick={() => show("reset")}>Lupa kata sandi?</button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      <EmailPanel account={account} />
      {!open && error && <p role="alert">{error}</p>}
      <dialog
        ref={ref}
        aria-labelledby="account-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => {
          setOpen(false);
          setIssued(undefined);
          setError("");
          setCopy(undefined);
        }}
      >
        {issued ? (
          <div>
            <h2 id="account-title">Simpan kode pemulihan</h2>
            <p>
              Kode ini hanya ditampilkan sekali. Simpan di pengelola sandi dan
              jangan bagikan kepada siapa pun.
            </p>
            <code className="recovery-value">
              {issued.code.match(/.{4}/g)?.join("-")}
            </code>
            <p>
              Berlaku sekali hingga{" "}
              {new Date(issued.expires).toLocaleDateString("id-ID", {
                dateStyle: "long",
              })}
              . Kode lama tidak berlaku lagi.
            </p>
            <div className="backup-buttons">
              <button
                className="accent"
                autoFocus
                onClick={() => ref.current?.close()}
              >
                Selesai
              </button>
            </div>
          </div>
        ) : (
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
                halaman masuk?
              </p>
            ) : (
              <>
                <p>
                  {mode === "delete" ? (
                    <>
                      Akun <strong>@{account?.username}</strong> dan semua data
                      belajarnya di cloud akan dihapus permanen. Semua perangkat
                      akan keluar. Data lokal tetap ada. Ekspor cadangan dahulu
                      jika perlu.
                    </>
                  ) : mode === "rotate" ? (
                    "Konfirmasi kata sandi untuk membuat kode sekali pakai. Kode baru langsung menggantikan kode lama."
                  ) : mode === "reset" ? (
                    "Masukkan kode yang kamu simpan sebelumnya. Mengganti kata sandi akan mengeluarkan semua perangkat."
                  ) : mode === "register" ? (
                    "Simpan kata sandi dengan aman. Setelah masuk, siapkan pemulihan akun di Pengaturan."
                  ) : (
                    "Data lokal tetap di perangkat ini sampai kamu memilih untuk menyalinnya."
                  )}
                </p>
                <AccountFields mode={mode} />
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
              <button
                type="submit"
                className={mode === "delete" ? "replace" : "accent"}
                disabled={busy}
              >
                {busy ? "Memproses…" : titles[mode]}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}

function AccountFields({ mode }: { mode: Dialog }) {
  return (
    <>
      {mode !== "rotate" && (
        <label>
          {mode === "delete" ? "Ketik nama pengguna tanpa @" : "Nama pengguna"}
          <input
            autoComplete={mode === "delete" ? "off" : "username"}
            name="username"
            required
            minLength={3}
            maxLength={32}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
      )}
      {mode === "register" && (
        <small>3–32 huruf Latin, angka, atau garis bawah.</small>
      )}
      {mode === "reset" && (
        <label>
          Kode pemulihan
          <input
            type="password"
            autoComplete="off"
            name="code"
            required
            maxLength={48}
          />
        </label>
      )}
      <label>
        {mode === "reset" ? "Kata sandi baru" : "Kata sandi"}
        <input
          type="password"
          autoComplete={
            mode === "register" || mode === "reset"
              ? "new-password"
              : "current-password"
          }
          name="password"
          required
          {...passwordLimits}
        />
      </label>
      <small>
        {passwordLimits.minLength}–{passwordLimits.maxLength} karakter.
      </small>
    </>
  );
}
