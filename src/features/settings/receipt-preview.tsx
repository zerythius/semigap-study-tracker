import { useState } from "react";
import { Mail } from "lucide-react";
import {
  backupNotice,
  notices,
  noticeKinds,
  type NoticeKind,
} from "../../domain/backup-notices";

export type NoticePreview = {
  subject: string;
  html: string;
  text: string;
  to: string[];
};
export function ReceiptPreview({ saved }: { saved?: NoticePreview }) {
  const [kind, setKind] = useState<NoticeKind>("manual");
  const [plain, setPlain] = useState(false);
  const notice = saved && kind === "manual" ? saved : backupNotice(kind);
  return (
    <details className="receipt-preview" open={!!saved}>
      <summary>
        <Mail aria-hidden />
        Pratinjau email <span>Simulasi</span>
      </summary>
      <p>
        Contoh tampilan saja. Tidak ada email yang dikirim atau data yang diubah
        saat melihat contoh.
      </p>
      <div
        className="notice-options"
        role="group"
        aria-label="Contoh notifikasi"
      >
        {noticeKinds.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {notices[k].label}
          </button>
        ))}
      </div>
      <div className="notice-header">
        <strong>{notice.subject}</strong>
        <small>
          {saved && kind === "manual"
            ? "Simulasi untuk " + saved.to[0]
            : "Contoh email"}{" "}
          · Zeryth Labs
        </small>
      </div>
      {plain ? (
        <p className="notice-text">{notice.text}</p>
      ) : (
        <iframe
          title="Isi pratinjau email Semigap"
          sandbox=""
          srcDoc={notice.html}
        />
      )}
      <button
        className="plain"
        type="button"
        onClick={() => setPlain((v) => !v)}
      >
        {plain ? "Lihat versi HTML" : "Lihat versi teks"}
      </button>
    </details>
  );
}
