"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { CheckCircle2, Plus, Undo2, X } from "lucide-react";
import type { StudySession } from "@/domain/study";
import { useStudy } from "@/providers/study-provider";
import { StorageConflict } from "@/storage/local-storage";
import { Editor } from "./editor";
import { SessionConflict, type Change } from "./model";

type Controls = {
  open: (session?: StudySession) => void;
  remove: (session: StudySession) => void;
};
const Context = createContext<Controls | null>(null);
export function useSessionActions() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing session controls");
  return value;
}
export function AddSession() {
  const { open } = useSessionActions();
  const state = useStudy();
  return (
    <button
      className="session-primary"
      disabled={state.status !== "ready"}
      onClick={() => open()}
    >
      <Plus size={18} />
      Tambah sesi
    </button>
  );
}
const messages = {
  add: "Sesi ditambahkan",
  edit: "Perubahan disimpan",
  restore: "Sesi dipulihkan",
  delete: "Sesi dihapus",
};

export function SessionActions({ children }: { children: ReactNode }) {
  const state = useStudy();
  const [editing, setEditing] = useState<{ session?: StudySession } | null>(
    null,
  );
  const [deleted, setDeleted] = useState<StudySession[]>([]);
  const [notice, setNotice] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const undo = deleted.at(-1);
  const undoButton = useRef<HTMLButtonElement>(null);
  const focusUndo = useRef(false);
  useEffect(() => {
    if (focusUndo.current) {
      undoButton.current?.focus();
      focusUndo.current = false;
    }
  }, [undo]);
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(null), 3200);
    return () => clearTimeout(timer);
  }, [notice]);
  async function save(change: Change) {
    try {
      if (state.status !== "ready") throw new SessionConflict();
      await state.commit(change);
    } catch (e) {
      const text =
        e instanceof SessionConflict || e instanceof StorageConflict
          ? "Data berubah. Tutup formulir dan periksa sesi terbaru."
          : "Gagal menyimpan. Periksa izin dan ruang penyimpanan browser.";
      if (change.kind === "edit" || change.kind === "add")
        throw new Error(text);
      setNotice({ text, error: true });
      return;
    }
    if (change.kind === "delete") {
      focusUndo.current = true;
      setDeleted((rows) => [...rows, change.session]);
      setNotice(null);
    } else {
      if (change.kind === "restore")
        setDeleted((rows) => rows.filter((s) => s.id !== change.session.id));
      setNotice({ text: messages[change.kind] });
    }
  }
  return (
    <Context.Provider
      value={{
        open: (session) => setEditing({ session }),
        remove: (session) => void save({ kind: "delete", session }),
      }}
    >
      {children}
      {editing && state.status === "ready" && (
        <Editor
          state={state}
          original={editing.session}
          close={() => setEditing(null)}
          save={save}
        />
      )}
      <div className="notices" aria-live="polite">
        {notice && (
          <div className="toast" role={notice.error ? "alert" : "status"}>
            {!notice.error && <CheckCircle2 size={18} />}
            {notice.text}
            <button
              aria-label="Tutup notifikasi"
              onClick={() => setNotice(null)}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {undo && (
          <div className="toast" key={undo.id}>
            <span>
              {messages.delete} · {undo.subject}
            </span>
            <button
              ref={undoButton}
              className="undo"
              onClick={() => void save({ kind: "restore", session: undo })}
            >
              <Undo2 size={16} />
              Urungkan
            </button>
            <button
              aria-label="Tutup opsi urungkan"
              onClick={() => setDeleted((rows) => rows.slice(0, -1))}
            >
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
