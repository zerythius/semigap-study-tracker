// Static copy only. Neither the message nor the preview accepts profile data.
export const notices = {
  manual: {
    label: "Manual",
    subject: "Cadangan manual Semigap tersimpan",
    title: "Cadanganmu siap",
    body: "Data belajarmu sudah dicadangkan. Lampiran materi tetap tersimpan terpisah.",
    next: "Buka Pengaturan, lalu pilih Cadangan privat untuk mengunduh atau memulihkan salinan manual.",
  },
  automatic: {
    label: "Otomatis",
    subject: "Cadangan otomatis Semigap diperbarui",
    title: "Salinan otomatis siap",
    body: "Semigap menyimpan salinan terbaru setelah sinkronisasi. Cadangan manualmu tetap terpisah.",
    next: "Lihat waktu penyimpanan terakhir di Pengaturan pada bagian Cadangan privat.",
  },
  failed: {
    label: "Gagal",
    subject: "Cadangan Semigap belum terkonfirmasi",
    title: "Periksa cadanganmu",
    body: "Semigap belum bisa memastikan salinan baru tersimpan.",
    next: "Perbarui daftar di Pengaturan dan cek waktu cadangan terakhir. Jika belum berubah, coba simpan lagi atau ekspor JSON.",
  },
} as const;
export type NoticeKind = keyof typeof notices;
export const noticeKinds = Object.keys(notices) as NoticeKind[];
export const receiptModes = ["simulate", "resend", "off"] as const;
export type ReceiptMode = (typeof receiptModes)[number];
export const outcomeText = {
  skipped: "",
  simulated: "Simulasi dibuat. Tidak ada email yang dikirim.",
  accepted: "Resend menerima permintaan pengiriman.",
  unverified: "Email utama belum terverifikasi.",
  limited: "Konfirmasi email dibatasi satu kali per jam.",
  unavailable: "Konfirmasi email tidak tersedia.",
  failed: "Pengiriman email belum terkonfirmasi.",
};
export type ReceiptOutcome = keyof typeof outcomeText;

export function backupNotice(kind: NoticeKind) {
  const { label, subject, title, body, next } = notices[kind];
  const footer = "Semigap Study Tracker · Zeryth Labs";
  const text = [title, body, next, footer].join("\n\n");
  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;background:#101619;color:#f4f8f7;font:16px/1.55 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px"><tr><td style="padding:22px 18px">
<p style="font-size:13px;font-weight:bold;letter-spacing:1px;color:${kind === "failed" ? "#ffc791" : "#79e5ba"};margin:0">SEMIGAP &nbsp; / &nbsp; ${label.toUpperCase()}</p>
<h1 style="font-size:23px;line-height:1.25;margin:16px 0 10px">${title}</h1>
<p style="margin:0 0 12px">${body}</p>
<p style="color:#d1dedb;margin:0 0 20px">${next}</p>
<p style="border-top:1px solid #39514e;color:#b4c7c2;font-size:13px;padding-top:14px;margin:0">${footer}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { label, subject, text, html };
}
