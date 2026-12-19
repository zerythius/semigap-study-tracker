import { useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Layers3,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import type { Category } from "@/domain/study";
import type { Ready } from "@/providers/study-provider";
import { SettingsError } from "./model";

export function Categories({ state }: { state: Ready }) {
  const [draft, setDraft] = useState<Category | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const expected = useRef(state.data);
  function edit(category?: Category) {
    expected.current = state.data;
    setDraft(
      category ?? {
        name: "",
        id: crypto.randomUUID(),
        color: "#A3E635",
        icon: "folder",
        isArchived: false,
      },
    );
    setError("");
    setNotice("");
    dialog.current?.showModal();
  }
  async function update(item: Category) {
    try {
      await state.commit({
        kind: "settings",
        action: "category",
        expected: draft ? expected.current : state.data,
        category: item,
      });
      setNotice("Kategori diperbarui.");
      setError("");
      dialog.current?.close();
    } catch (e) {
      setNotice("");
      setError(
        e instanceof SettingsError
          ? e.message
          : "Kategori gagal disimpan. Periksa koneksi atau penyimpanan.",
      );
    }
  }
  return (
    <section className="panel">
      <div className="settings-title">
        <h2>
          <Layers3 />
          Kategori
        </h2>
        <button className="plain" onClick={() => edit()}>
          <Plus />
          Tambah
        </button>
      </div>
      <div className="categories">
        {state.data.categories.map((c) => (
          <div key={c.id} className="category">
            <span style={{ background: c.color }} />
            <div>
              {c.name}
              {c.isArchived && <small>Diarsipkan</small>}
            </div>
            <button
              aria-label={"Edit " + c.name}
              title="Edit"
              onClick={() => edit(c)}
            >
              <Pencil />
            </button>
            <button
              aria-label={(c.isArchived ? "Pulihkan " : "Arsipkan ") + c.name}
              title={c.isArchived ? "Pulihkan" : "Arsipkan"}
              onClick={() => update({ ...c, isArchived: !c.isArchived })}
            >
              {c.isArchived ? <ArchiveRestore /> : <Archive />}
            </button>
          </div>
        ))}
      </div>
      <p>Arsipkan kategori tanpa menghapus sesi sebelumnya.</p>
      {notice && <p role="status">{notice}</p>}
      {!draft && error && <p role="alert">{error}</p>}
      <dialog
        ref={dialog}
        aria-labelledby="category-title"
        onClose={() => {
          setDraft(null);
          setError("");
        }}
      >
        <div className="settings-title">
          <h2 id="category-title">
            {state.data.categories.some((c) => c.id === draft?.id)
              ? "Edit kategori"
              : "Tambah kategori"}
          </h2>
          <button aria-label="Tutup" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        {draft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void update(draft);
            }}
          >
            <div className="settings-fields">
              <label>
                Nama kategori
                <input
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label>
                Warna
                <input
                  type="color"
                  value={draft.color}
                  onChange={(e) =>
                    setDraft({ ...draft, color: e.target.value })
                  }
                />
              </label>
            </div>
            {error && <p role="alert">{error}</p>}
            <button className="save">Simpan kategori</button>
          </form>
        )}
      </dialog>
    </section>
  );
}
