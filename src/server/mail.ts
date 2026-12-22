import { randomBytes } from "node:crypto";
import { emailAddress } from "../domain/cloud";

export function mailer() {
  const {
    VERCEL,
    SEMIGAP_WORKER_URL,
    SEMIGAP_TEST_MAIL,
    RESEND_API_KEY,
    SEMIGAP_MAIL_FROM,
  } = process.env;
  // No arbitrary transport URLs or credentials in fixture mode.
  if (
    !VERCEL &&
    !process.env.VERCEL_ENV &&
    SEMIGAP_WORKER_URL === "http://127.0.0.1:3399" &&
    SEMIGAP_TEST_MAIL === "1"
  )
    return {
      url: "http://127.0.0.1:3399/mail",
      from: "fixture@example.test",
      key: null,
    };
  if (SEMIGAP_TEST_MAIL) return null;
  const sender = emailAddress.safeParse(SEMIGAP_MAIL_FROM);
  if (!sender.success || !RESEND_API_KEY?.trim()) return null;
  return {
    url: "https://api.resend.com/emails",
    from: sender.data,
    key: RESEND_API_KEY,
  };
}

export function emailChallenge() {
  return {
    code: randomBytes(6).toString("hex"),
    expires: Date.now() + 15 * 60_000,
  };
}

export async function deliver(
  config: NonNullable<ReturnType<typeof mailer>>,
  to: string,
  code: string,
  purpose: "verify" | "reset",
) {
  const subject =
    purpose === "verify"
      ? "Verifikasi email Semigap"
      : "Atur ulang kata sandi Semigap";
  const task =
    purpose === "verify"
      ? "memverifikasi alamat email"
      : "mengganti kata sandi";
  const response = await fetch(config.url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(7000),
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(config.key ? { Authorization: "Bearer " + config.key } : {}),
    },
    body: JSON.stringify({
      from: "Semigap <" + config.from + ">",
      to: [to],
      subject,
      text: `Masukkan kode ini di Semigap untuk ${task}.\n\n${code.match(/.{4}/g)!.join("-")}\n\nKode berlaku 15 menit dan hanya bisa dipakai sekali. Jangan bagikan kepada siapa pun. Jika kamu tidak meminta kode, abaikan email ini.`,
    }),
  });
  if (!response.ok) throw Error("Delivery unsuccessful");
}

export async function sendBackupReceipt(address: string) {
  const config = mailer();
  if (!config?.key) return false;
  const response = await fetch(config.url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(7000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + config.key,
    },
    body: JSON.stringify({
      from: "Semigap <" + config.from + ">",
      to: [emailAddress.parse(address)],
      subject: "Cadangan Semigap tersimpan",
      text: "Cadangan JSON akunmu telah disimpan. Buka Pengaturan di Semigap untuk mengunduhnya. Lampiran materi disimpan terpisah.",
    }),
  });
  return response.ok;
}
