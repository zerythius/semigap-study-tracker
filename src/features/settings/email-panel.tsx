import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  emailRequest,
  emailAddress,
  passwordLimits,
  type Account,
} from "../../domain/cloud";
import { request, CloudError } from "../../storage/cloud";

const infoSchema = z.object({
  enabled: z.boolean(),
  verified: emailAddress.nullish(),
});
type Mode = "verify" | "reset" | "remove";
type Step = { mode: Mode; sent?: { username: string; email: string } };

export function EmailPanel({ account }: { account?: Account }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [info, setInfo] = useState<z.infer<typeof infoSchema>>();
  const [step, setStep] = useState<Step>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const id = account?.id;
  useEffect(() => {
    let active = true;
    void request({ action: "emailInfo", id })
      .then((result) => {
        if (active) setInfo(infoSchema.parse(result));
      })
      .catch(() => {
        if (active) setInfo(undefined);
      });
    return () => {
      active = false;
    };
  }, [id]);
  useEffect(() => {
    if (!step) return;
    dialog.current?.showModal();
    dialog.current?.querySelector("input")?.focus();
  }, [step]);
  if (!info?.enabled) return null;
  const verified = info.verified;
  function open(mode: Mode) {
    setNotice("");
    setError("");
    setStep({ mode });
  }
  const remove = step?.mode === "remove";
  const reset = step?.mode === "reset";
  const sent = step?.sent;
  async function submit(fields: FormData) {
    if (!step || busy) return;
    const password = fields.get("password");
    const email = sent?.email ?? String(fields.get("email") ?? "");
    const username = sent?.username ?? String(fields.get("username") ?? "");
    const code = fields.get("code");
    const parsed = emailRequest.safeParse(
      remove
        ? { action: "emailRemove", id, password }
        : reset
          ? sent
            ? { action: "emailFinish", username, code, password }
            : { action: "emailStart", username, email }
          : sent
            ? { action: "verifyFinish", id, email, code }
            : { action: "verifyStart", id, email, password },
    );
    if (!parsed.success)
      return setError(
        sent
          ? "Periksa kode 12 karakter dan isian lainnya."
          : "Periksa alamat email dan isian lainnya.",
      );
    setBusy(true);
    setError("");
    try {
      await request(parsed.data);
      if (
        parsed.data.action === "emailStart" ||
        parsed.data.action === "verifyStart"
      ) {
        setStep({
          mode: step.mode,
          sent: { username, email: parsed.data.email },
        });
        return;
      }
      if (!reset) setInfo({ enabled: true, verified: remove ? null : email });
      setNotice(
        remove
          ? "Email pemulihan dilepas."
          : reset
            ? "Kata sandi diperbarui. Masuk lagi dan buat kode pemulihan baru."
            : "Email berhasil diverifikasi.",
      );
      dialog.current?.close();
    } catch (e) {
      setError(
        e instanceof CloudError && e.status === 429
          ? "Terlalu banyak permintaan. Coba lagi dalam 15 menit."
          : e instanceof CloudError && e.status === 401
            ? sent
              ? "Kode tidak valid atau sudah kedaluwarsa."
              : "Periksa kata sandi atau masuk kembali."
            : "Permintaan gagal. Coba lagi nanti.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="email-panel">
      {account && (
        <p>
          {verified ? (
            <>
              Email terverifikasi <strong>{verified}</strong>
            </>
          ) : (
            "Tambahkan email untuk memulihkan akun jika lupa kata sandi."
          )}
        </p>
      )}
      <div className="account-security">
        {account ? (
          <>
            <button onClick={() => open("verify")}>
              {verified ? "Ganti email" : "Verifikasi email"}
            </button>
            {verified && (
              <button onClick={() => open("remove")}>Lepas email</button>
            )}
          </>
        ) : (
          <button onClick={() => open("reset")}>Pulihkan lewat email</button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      <dialog
        ref={dialog}
        aria-labelledby="email-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => {
          setStep(undefined);
          setError("");
        }}
      >
        {step && (
          <form
            key={step.mode + String(!!sent)}
            onSubmit={(event) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}
          >
            <h2 id="email-title">
              {remove
                ? "Lepas email"
                : reset
                  ? "Pulihkan lewat email"
                  : "Verifikasi email"}
            </h2>
            {remove ? (
              <p>
                Alamat {verified} tidak bisa dipakai lagi untuk memulihkan akun.
                Kode email yang tertunda akan dibatalkan.
              </p>
            ) : sent ? (
              <>
                <p>
                  {reset
                    ? "Jika nama pengguna dan email terverifikasi cocok, kode akan dikirim ke alamat tersebut."
                    : "Periksa kotak masuk " + sent.email + "."}{" "}
                  Kode berlaku 15 menit. Gunakan kode terbaru.
                </p>
                <label>
                  Kode email
                  <input
                    name="code"
                    autoComplete="one-time-code"
                    required
                    maxLength={24}
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </label>
              </>
            ) : (
              <>
                <p>
                  {reset
                    ? "Gunakan alamat yang sudah diverifikasi di akunmu."
                    : verified
                      ? "Email lama tetap aktif sampai alamat baru terverifikasi."
                      : "Kami akan mengirim kode untuk memastikan email ini milikmu."}
                </p>
                {reset && (
                  <label>
                    Nama pengguna
                    <input
                      name="username"
                      required
                      minLength={3}
                      maxLength={32}
                      autoComplete="username"
                      autoCapitalize="none"
                    />
                  </label>
                )}
                <label>
                  Alamat email
                  <input
                    name="email"
                    type="email"
                    required
                    maxLength={254}
                    autoComplete="email"
                  />
                </label>
              </>
            )}
            {(reset ? !!sent : !sent) && (
              <label>
                {reset ? "Kata sandi baru" : "Kata sandi saat ini"}
                <input
                  type="password"
                  name="password"
                  required
                  {...passwordLimits}
                  autoComplete={reset ? "new-password" : "current-password"}
                />
                <small>
                  {reset
                    ? `${passwordLimits.minLength}–${passwordLimits.maxLength} karakter. Semua perangkat akan keluar.`
                    : "Konfirmasi kata sandi untuk melanjutkan."}
                </small>
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="backup-buttons">
              <button
                type="button"
                disabled={busy}
                onClick={() => dialog.current?.close()}
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className={remove ? "replace" : "accent"}
              >
                {busy
                  ? "Memproses…"
                  : remove
                    ? "Lepas email"
                    : !sent
                      ? "Kirim kode"
                      : reset
                        ? "Simpan kata sandi"
                        : "Verifikasi"}
              </button>
            </div>
            {sent && (
              <div className="account-security">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => open(step.mode)}
                >
                  Minta kode baru
                </button>
              </div>
            )}
          </form>
        )}
      </dialog>
    </div>
  );
}
