import { useEffect, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { ExternalLink, X } from "lucide-react";
import type { Ready } from "@/providers/study-provider";
import { scheduleSchema, type Schedule } from "@/domain/study";
import {
  frequencies,
  googleUrl,
  offsets,
  reminderText,
  startAt,
} from "./calendar";

const DownloadLink = dynamic(() => import("./download"));

export type Selection =
  | { mode: "new"; day: string }
  | { mode: "edit" | "delete" | "export"; schedule: Schedule };

export function ScheduleDialog({
  selection,
  state,
  close,
  saved,
}: {
  selection: Selection;
  state: Ready;
  close: () => void;
  saved: (message: string, day?: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [expected] = useState(state.data);
  const zone = expected.settings.timezone;
  const original = selection.mode === "new" ? undefined : selection.schedule;
  const [repeat, setRepeat] = useState<string>(original?.repeat ?? "once");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const titles = {
    new: "Tambah jadwal",
    edit: "Edit jadwal",
    delete: "Hapus jadwal?",
    export: "Google Calendar",
  };
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    let value: Schedule | null = null;
    if (selection.mode !== "delete") {
      const form = new FormData(event.currentTarget);
      const result = scheduleSchema.safeParse({
        id: original?.id ?? crypto.randomUUID(),
        subject: form.get("subject"),
        categoryId: form.get("categoryId"),
        date: form.get("date"),
        time: form.get("time"),
        minutes: Number(form.get("minutes")),
        repeat,
        until: form.get("until") || null,
        reminder:
          form.get("reminder") === "" ? null : Number(form.get("reminder")),
      });
      if (!result.success) {
        setError(
          "Periksa topik, durasi, dan tanggal akhir. Tanggal akhir tidak boleh sebelum tanggal mulai.",
        );
        return;
      }
      value = result.data;
      if (!startAt(value, zone)) {
        setError(
          "Jam ini tidak tersedia di zona waktu tersebut. Pilih jam lain.",
        );
        return;
      }
    }
    setBusy(true);
    try {
      await state.commit({ kind: "schedule", expected, original, value });
      ref.current?.close();
      saved(
        value ? "Jadwal disimpan." : "Jadwal dihapus.",
        selection.mode === "new" ? value?.date : undefined,
      );
    } catch {
      setBusy(false);
      setError(
        "Jadwal belum tersimpan. Buka kembali formulir dan periksa koneksi atau penyimpanan.",
      );
    }
  }
  const url =
    selection.mode === "export" ? googleUrl(selection.schedule, zone) : null;
  return (
    <dialog
      className="editor schedule-editor"
      aria-labelledby="schedule-title"
      ref={ref}
      onClose={close}
    >
      <form onSubmit={submit}>
        <div className="session-heading">
          <h2 id="schedule-title">{titles[selection.mode]}</h2>
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => ref.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        {selection.mode === "export" ? (
          <>
            <strong>{selection.schedule.subject}</strong>
            <span>
              {selection.schedule.date} · {selection.schedule.time} · {zone} ·{" "}
              {frequencies[selection.schedule.repeat]}
            </span>
            {url ? (
              <>
                <p>
                  Google akan menerima judul dan waktu jadwal saat tautan
                  dibuka. Periksa pengulangan dan atur notifikasi di Google
                  sebelum menyimpan.
                </p>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="google-open"
                >
                  <ExternalLink size={17} /> Buka Google Calendar
                </a>
                <DownloadLink schedule={selection.schedule} zone={zone} />
                <p>
                  File .ics menyertakan pengulangan dan pengingat pilihanmu.
                  Gunakan satu cara saja agar jadwal tidak ganda. Perubahan
                  berikutnya tidak tersinkron otomatis.
                </p>
              </>
            ) : (
              <p>Ubah waktu jadwal terlebih dahulu.</p>
            )}
          </>
        ) : (
          <>
            {selection.mode === "delete" ? (
              <p>
                Hapus “{selection.schedule.subject}”
                {selection.schedule.repeat !== "once"
                  ? " beserta seluruh pengulangannya"
                  : ""}
                ? Sesi yang sudah dicatat dan salinan di Google Calendar tetap
                ada.
              </p>
            ) : (
              <>
                {original && original.repeat !== "once" && (
                  <p>Perubahan berlaku untuk seluruh rangkaian jadwal.</p>
                )}
                <label>
                  Topik
                  <input
                    name="subject"
                    maxLength={100}
                    required
                    defaultValue={original?.subject}
                    placeholder="Misalnya, Penalaran matematika"
                  />
                </label>
                <label>
                  Kategori
                  <select
                    name="categoryId"
                    defaultValue={original?.categoryId}
                    required
                  >
                    {expected.categories
                      .filter(
                        (c) => !c.isArchived || original?.categoryId === c.id,
                      )
                      .map((c) => (
                        <option value={c.id} key={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="field-pair">
                  <label>
                    Tanggal mulai
                    <input
                      type="date"
                      name="date"
                      required
                      defaultValue={
                        selection.mode === "new"
                          ? selection.day
                          : selection.schedule.date
                      }
                    />
                  </label>
                  <label>
                    Jam mulai
                    <input
                      type="time"
                      name="time"
                      required
                      defaultValue={original?.time ?? "09:00"}
                    />
                  </label>
                </div>
                <div className="field-pair">
                  <label>
                    Durasi (menit)
                    <input
                      type="number"
                      name="minutes"
                      min={1}
                      max={720}
                      required
                      defaultValue={original?.minutes ?? 60}
                    />
                  </label>
                  <label>
                    Ulangi
                    <select
                      name="repeat"
                      value={repeat}
                      onChange={(e) => setRepeat(e.target.value)}
                    >
                      {Object.entries(frequencies).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {repeat !== "once" && (
                  <label>
                    Berakhir pada (opsional)
                    <input
                      type="date"
                      name="until"
                      defaultValue={original?.until ?? ""}
                    />
                  </label>
                )}
                {(repeat === "monthly" || repeat === "yearly") && (
                  <p>
                    Tanggal yang tidak ada, seperti 31 Februari, akan dilewati.
                  </p>
                )}
                <label>
                  Pengingat
                  <select
                    name="reminder"
                    defaultValue={original ? (original.reminder ?? "") : 15}
                  >
                    <option value="">Tanpa pengingat</option>
                    {offsets.map((n) => (
                      <option key={n} value={n}>
                        {reminderText(n)}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  Waktu mengikuti Pengaturan ({zone}). Pengingat muncul di
                  aplikasi saat terbuka.
                </p>
              </>
            )}
            {error && <div role="alert">{error}</div>}
            <div className="actions">
              <button type="button" onClick={() => ref.current?.close()}>
                Batal
              </button>
              <button
                disabled={busy}
                className={
                  selection.mode === "delete" ? "remove" : "session-primary"
                }
              >
                {selection.mode === "delete" ? "Hapus jadwal" : "Simpan jadwal"}
              </button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
