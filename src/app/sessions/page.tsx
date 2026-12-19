"use client";
import { useState } from "react";
import { BookOpen, Pencil, Search, Trash2 } from "lucide-react";
import { useStudy } from "@/providers/study-provider";
import { duration } from "@/features/dashboard/statistics";
import { AddSession, useSessionActions } from "@/features/sessions/actions";
import { emptyFilters, filterSessions } from "@/features/sessions/model";

const formatDate = new Intl.DateTimeFormat("id-ID", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});
export default function Sessions() {
  const state = useStudy();
  const { open, remove } = useSessionActions();
  const [filters, set] = useState(emptyFilters);
  if (state.status === "loading") return <p role="status">Memuat sesi…</p>;
  if (state.status === "error")
    return (
      <p role="alert">
        Sesi tidak dapat dibaca. Buka Ringkasan untuk memeriksa data.
      </p>
    );
  const { sessions, categories } = state.data;
  const byId = new Map(categories.map((c) => [c.id, c]));
  const rows = filterSessions(sessions, filters);
  const active = Object.values(filters).some(Boolean);
  return (
    <>
      <div className="session-heading">
        <h1>Sesi belajar</h1>
        <AddSession />
      </div>
      <section className="log panel" aria-label="Riwayat belajar">
        <div className="filters">
          <label className="search">
            <span className="sr-only">Cari topik atau catatan</span>
            <Search size={18} />
            <input
              type="search"
              placeholder="Cari topik atau catatan"
              value={filters.query}
              onChange={(e) => set({ ...filters, query: e.target.value })}
            />
          </label>
          <select
            aria-label="Filter kategori"
            value={filters.categoryId}
            onChange={(e) => set({ ...filters, categoryId: e.target.value })}
          >
            <option value="">Semua kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label="Filter tanggal"
            value={filters.date}
            onChange={(e) => set({ ...filters, date: e.target.value })}
          />
        </div>
        <div className="session-heading summary">
          <span role="status">
            {rows.length} sesi ·{" "}
            {duration(rows.reduce((sum, s) => sum + s.durationSeconds, 0))}
          </span>
          {active && (
            <button onClick={() => set(emptyFilters)}>Reset filter</button>
          )}
        </div>
        {!rows.length ? (
          <div className="no-sessions">
            <BookOpen size={32} />
            <h2>
              {active ? "Tidak ada sesi yang cocok" : "Belum ada sesi belajar"}
            </h2>
            <p>
              {active
                ? "Coba kata kunci atau tanggal lain."
                : "Pilih Tambah sesi untuk mencatat waktu belajarmu."}
            </p>
          </div>
        ) : (
          <div className="session-list">
            {rows.map((s) => {
              const category = byId.get(s.categoryId)!;
              return (
                <article key={s.id}>
                  <div className="session-info">
                    <div className="meta">
                      <i style={{ background: category.color }} />
                      {category.name}
                      <time dateTime={s.date}>
                        {formatDate.format(new Date(s.date))}
                      </time>
                    </div>
                    <h2>{s.subject}</h2>
                    {s.notes && <p>{s.notes}</p>}
                  </div>
                  <strong>{duration(s.durationSeconds)}</strong>
                  <div className="row-actions">
                    <button
                      aria-label={"Edit " + s.subject}
                      onClick={() => open(s)}
                    >
                      <Pencil size={17} />
                    </button>
                    <button
                      aria-label={"Hapus " + s.subject}
                      onClick={() => remove(s)}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
