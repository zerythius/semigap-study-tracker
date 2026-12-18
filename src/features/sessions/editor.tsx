import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { manualMinutes, type StudySession } from "@/domain/study";
import type { Ready } from "@/providers/study-provider";
import { localDay } from "../dashboard/statistics";
import { fields, usesSeconds, makeSession, type Change } from "./model";

export function Editor({
  state,
  original,
  close,
  save,
}: {
  state: Ready;
  original?: StudySession;
  close: () => void;
  save: (change: Change) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const seconds = usesSeconds(original);
  const title = original ? "Edit sesi" : "Tambah sesi";
  const categories = state.data.categories.filter(
    (c) => !c.isArchived || original?.categoryId === c.id,
  );
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    node.querySelector("input")?.focus();
    return () => node.close();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = fields(original).safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!result.success) {
      setError("Isi topik, kategori, tanggal valid, dan durasi yang sesuai.");
      return;
    }
    setBusy(true);
    try {
      const session = makeSession(result.data, original);
      await save(
        original
          ? { kind: "edit", session, original }
          : { kind: "add", session },
      );
      dialog.current?.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sesi gagal disimpan.");
      setBusy(false);
    }
  }
  return (
    <dialog
      className="editor"
      ref={dialog}
      aria-labelledby="editor-title"
      onClose={(e) => {
        if (!e.currentTarget.open) close();
      }}
    >
      <form onSubmit={submit}>
        <div className="session-heading">
          <h2 id="editor-title">{title}</h2>
          <button
            aria-label="Tutup"
            type="button"
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </div>
        <label>
          Topik
          <input
            name="subject"
            required
            pattern=".*\S.*"
            defaultValue={original?.subject}
            placeholder="Misalnya, Persamaan kuadrat"
          />
        </label>
        <label>
          Kategori
          <select
            name="categoryId"
            required
            defaultValue={original?.categoryId}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="field-pair">
          <label>
            Tanggal
            <input
              type="date"
              name="date"
              required
              defaultValue={
                original?.date ??
                localDay(new Date(), state.data.settings.timezone)
              }
            />
          </label>
          <label>
            Durasi ({seconds ? "detik" : "menit"})
            <input
              name="duration"
              type="number"
              required
              min={seconds ? 1 : (manualMinutes.minValue ?? 1)}
              max={seconds ? undefined : (manualMinutes.maxValue ?? undefined)}
              step="1"
              defaultValue={
                original ? original.durationSeconds / (seconds ? 1 : 60) : 25
              }
            />
          </label>
        </div>
        <label>
          Catatan (opsional)
          <textarea
            name="notes"
            rows={3}
            defaultValue={original?.notes}
            placeholder="Apa yang kamu pelajari?"
          />
        </label>
        {error && <div role="alert">{error}</div>}
        <div className="actions">
          <button type="button" onClick={() => dialog.current?.close()}>
            Batal
          </button>
          <button disabled={busy} className="session-primary" type="submit">
            {original ? "Simpan perubahan" : "Simpan sesi"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
