import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { z } from "zod";
import { recoveryCode } from "../../domain/cloud";
import { CloudRepository } from "../../storage/cloud";
import { storageKey } from "../../storage/local-storage";
import { ExamOptions } from "../dashboard/countdown";
import { SettingsError } from "./model";
import { initials, personalize } from "./profile";

export const issuedCode = z.object({ code: recoveryCode, expires: z.int() });
export const registration = z.object({
  id: z.uuid(),
  recovery: issuedCode.nullable(),
});
export type Registration = z.infer<typeof registration>;

export function Onboarding({
  account,
  clearCode,
}: {
  account: Registration;
  clearCode: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [setup, next] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const [local] = useState(() => {
    try {
      return !!localStorage.getItem(storageKey);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (setup) dialog.current?.querySelector("input")?.focus();
  }, [setup]);
  const finish = () => window.location.reload();
  return (
    <dialog
      ref={dialog}
      aria-labelledby="setup-title"
      className="setup"
      onCancel={(e) => e.preventDefault()}
    >
      <div className="setup-step">AKUN BARU · {setup ? "2" : "1"} / 2</div>
      {setup ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const fields = new FormData(e.currentTarget);
            setBusy(true);
            warn("");
            try {
              const repo = await CloudRepository.connect();
              if (!repo || repo.account.id !== account.id || repo.version !== 0)
                throw new SettingsError(
                  "Sesi atau profil berubah. Lewati langkah ini dan periksa Pengaturan.",
                );
              const current = await repo.load();
              if (!current) throw Error();
              await repo.save(
                personalize(
                  current,
                  name,
                  Number(fields.get("weekly")),
                  String(fields.get("exam")) || undefined,
                ),
              );
              finish();
            } catch (err) {
              warn(
                err instanceof SettingsError
                  ? err.message
                  : "Gagal menyimpan. Coba lagi atau lanjutkan ke akun.",
              );
              setBusy(false);
            }
          }}
        >
          <div className="setup-heading">
            <span className="initials" aria-hidden>
              {initials(name) || "?"}
            </span>
            <h2 id="setup-title">Rencana belajarmu</h2>
          </div>
          <p>Kamu bisa mengubahnya lagi nanti.</p>
          <label>
            Nama panggilan
            <input
              autoComplete="nickname"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={40}
              placeholder="Nama yang kamu suka"
            />
          </label>
          <label>
            Target mingguan (jam)
            <input
              name="weekly"
              type="number"
              min="1"
              max="168"
              required
              defaultValue="10"
            />
          </label>
          <label>
            Tanggal UTBK 2027
            <select name="exam">
              <ExamOptions />
            </select>
          </label>
          {local && (
            <p>
              Ingin menyalin catatan lokal? Pilih Lewati, lalu buka Pengaturan →
              Salin data lokal sebelum mengedit akun.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="backup-buttons">
            <button type="button" disabled={busy} onClick={finish}>
              Lewati
            </button>
            <button className="accent" disabled={busy}>
              {busy ? "Menyimpan…" : "Simpan rencana"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <h2 id="setup-title">
            <ShieldCheck aria-hidden />
            Amankan akunmu
          </h2>
          {account.recovery ? (
            <>
              <p>
                Simpan kode pemulihan ini di pengelola kata sandi. Kode hanya
                ditampilkan sekali.
              </p>
              <code className="setup-code">
                {account.recovery.code.match(/.{4}/g)?.join("-")}
              </code>
              <p>
                Gunakan sekali jika lupa kata sandi. Berlaku hingga{" "}
                {new Date(account.recovery.expires).toLocaleDateString(
                  "id-ID",
                  { dateStyle: "long" },
                )}
                .
              </p>
            </>
          ) : (
            <p role="alert">
              Akun berhasil dibuat. Kode belum tersedia. Buat kode pemulihan di
              Pengaturan.
            </p>
          )}
          <div className="backup-buttons">
            <button
              className="accent"
              onClick={() => {
                clearCode();
                next(true);
              }}
            >
              {account.recovery ? "Kode sudah disimpan" : "Lanjutkan"}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
