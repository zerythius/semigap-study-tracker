import { CalendarCog, GraduationCap, X, ArrowUpRight } from "lucide-react";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { utbk2027 } from "@/domain/study";
import type { Ready } from "@/providers/study-provider";
import { SettingsError } from "../settings/model";
import { countdown } from "./insights";
import { shift } from "./statistics";

const fmt = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dates: string[] = [];
for (let d = utbk2027.start; d <= utbk2027.end; d = shift(d, 1)) dates.push(d);

export function Countdown({
  data,
  commit,
  today,
}: Pick<Ready, "data" | "commit"> & { today: string }) {
  const personal = data.settings.utbk2027Date;
  const { target, days, label } = countdown(today, personal);
  const dialog = useRef<HTMLDialogElement>(null);
  const [expected, setExpected] = useState<typeof data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (expected) dialog.current?.showModal();
  }, [expected]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!expected || busy) return;
    const date = String(new FormData(e.currentTarget).get("exam") || "");
    setBusy(true);
    try {
      await commit({
        kind: "settings",
        action: "exam",
        date: date || undefined,
        expected,
      });
      dialog.current?.close();
    } catch (err) {
      setError(
        err instanceof SettingsError
          ? err.message
          : "Gagal menyimpan. Tutup dan buka lagi untuk mencoba ulang.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel exam" aria-label="Hitung mundur UTBK">
      <h2>
        <GraduationCap size={22} aria-hidden />{" "}
        {personal ? "UTBK saya" : "UTBK-SNBT 2027"}
      </h2>
      <button
        className="exam-edit"
        aria-label="Atur tanggal UTBK"
        title="Atur tanggal UTBK"
        onClick={() => {
          setExpected(data);
          setError("");
        }}
      >
        <CalendarCog size={19} />
      </button>
      <div className="exam-count" aria-live="polite">
        {days ? (
          <>
            <strong>{days}</strong> hari lagi
          </>
        ) : (
          <b>{label}</b>
        )}
      </div>
      <div className="exam-date">
        {personal ? "Tanggal ujian" : "Hari pertama"} ·{" "}
        <time dateTime={target}>{fmt.format(new Date(target))}</time>
      </div>
      {expected && (
        <dialog
          ref={dialog}
          className="editor"
          aria-labelledby="exam-title"
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
          onClose={() => setExpected(null)}
        >
          <form onSubmit={save}>
            <div className="session-heading">
              <h2 id="exam-title">Tanggal UTBK 2027</h2>
              <button
                type="button"
                disabled={busy}
                aria-label="Tutup"
                onClick={() => dialog.current?.close()}
              >
                <X size={19} />
              </button>
            </div>
            <p>
              Hitung mundur mengikuti hari pertama UTBK. Pilih tanggal di kartu
              peserta untuk melihat sisa waktu menuju ujianmu.
            </p>
            <label>
              Tanggal ujian
              <select
                name="exam"
                defaultValue={expected.settings.utbk2027Date ?? ""}
              >
                <ExamOptions />
              </select>
            </label>
            {error && <div role="alert">{error}</div>}
            <div className="actions">
              <a
                className="back"
                target="_blank"
                rel="noreferrer"
                href="https://snpmb.id/jadwal-penting"
              >
                Jadwal SNPMB <ArrowUpRight size={15} aria-hidden />
              </a>
              <button type="submit" disabled={busy} className="session-primary">
                Simpan
              </button>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}

export function ExamOptions() {
  return (
    <>
      <option value="">Hari pertama (otomatis)</option>
      {dates.map((d) => (
        <option key={d} value={d}>
          {fmt.format(new Date(d))}
        </option>
      ))}
    </>
  );
}
