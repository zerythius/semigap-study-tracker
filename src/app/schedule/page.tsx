"use client";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Globe2,
  Pencil,
  Plus,
  Repeat2,
  Trash2,
} from "lucide-react";
import { Temporal } from "@js-temporal/polyfill";
import { useDemo, useStudy, type Ready } from "@/providers/study-provider";
import { Selector } from "@/components/ui/selector";
import { localDay, shift, weekStart } from "@/features/dashboard/statistics";
import {
  occurrence,
  frequencies,
  reminderText,
  startAt,
} from "@/features/schedule/calendar";
import { ScheduleDialog, type Selection } from "@/features/schedule/editor";
import "./schedule.css";

function format(day: string, options: Intl.DateTimeFormatOptions) {
  return new Date(day).toLocaleDateString("id-ID", {
    ...options,
    timeZone: "UTC",
  });
}
function Agenda({ state }: { state: Ready }) {
  const demo = useDemo();
  const { schedules, categories, settings } = state.data;
  const zone = settings.timezone;
  const [now, setNow] = useState(() => new Date());
  const today = localDay(now, zone);
  const [chosen, choose] = useState<string | null>(null);
  const day = chosen ?? today;
  const [view, setView] = useState<"day" | "all">("day");
  const [selection, open] = useState<Selection | null>(null);
  const [message, notify] = useState("");
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(""), 3500);
    return () => clearTimeout(timer);
  }, [message]);
  const keyboardMove = useRef(false);
  const currentDate = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (keyboardMove.current) currentDate.current?.focus();
    keyboardMove.current = false;
  }, [day]);
  const month = day.slice(0, 7);
  const first = weekStart(month + "-01", settings.weekStartsOn);
  const days = Array.from({ length: 42 }, (_, i) => shift(first, i));
  const visible = schedules
    .filter((s) => view === "all" || occurrence(s, zone, day))
    .sort(
      (a, b) =>
        (view === "all" ? a.date.localeCompare(b.date) : 0) ||
        a.time.localeCompare(b.time),
    );
  function select(date: string | null) {
    choose(date);
    setView("day");
  }
  function move(months: number) {
    select(Temporal.PlainDate.from(day).add({ months }).toString());
  }
  return (
    <>
      <div className="session-heading">
        <h1>Jadwal</h1>
        <button
          className="session-primary"
          onClick={() => open({ mode: "new", day })}
        >
          <Plus size={18} />
          Tambah jadwal
        </button>
      </div>
      <div className="planner">
        <section className="panel month" aria-label="Kalender belajar">
          <div className="session-heading">
            <h2 aria-live="polite">
              {format(day, { month: "long", year: "numeric" })}
            </h2>
            <div>
              <button aria-label="Bulan sebelumnya" onClick={() => move(-1)}>
                <ChevronLeft size={18} />
              </button>
              <button aria-label="Bulan berikutnya" onClick={() => move(1)}>
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
          <div className="dates">
            {days.slice(0, 7).map((d) => (
              <span key={d}>{format(d, { weekday: "short" })}</span>
            ))}
            {days.map((d) => {
              const active = schedules.some((s) => occurrence(s, zone, d));
              return (
                <button
                  key={d}
                  ref={d === day ? currentDate : undefined}
                  tabIndex={d === day ? 0 : -1}
                  onKeyDown={(event) => {
                    const steps: Record<string, number> = {
                      ArrowRight: 1,
                      ArrowLeft: -1,
                      ArrowUp: -7,
                      ArrowDown: 7,
                    };
                    if (!steps[event.key]) return;
                    event.preventDefault();
                    keyboardMove.current = true;
                    select(shift(d, steps[event.key]));
                  }}
                  aria-current={d === today ? "date" : undefined}
                  aria-pressed={d === day}
                  aria-label={
                    format(d, { dateStyle: "long" }) +
                    (active ? ", ada jadwal" : "")
                  }
                  className={d.startsWith(month) ? "" : "outside"}
                  onClick={() => select(d)}
                >
                  {Number(d.slice(-2))}
                  {active && <i />}
                </button>
              );
            })}
          </div>
          <div className="zone">
            <Globe2 size={16} />
            {zone}
            <button onClick={() => select(null)}>Hari ini</button>
          </div>
        </section>
        <section className="plan-list" aria-label="Agenda belajar">
          <div className="session-heading">
            <h2>
              {view === "day"
                ? format(day, {
                    weekday: "long",
                    day: "numeric",
                    month: "short",
                  })
                : "Semua jadwal"}
            </h2>
            <Selector
              label="Tampilan jadwal"
              options={
                [
                  ["day", "Agenda"],
                  ["all", "Semua"],
                ] as const
              }
              value={view}
              choose={setView}
            />
          </div>
          {!visible.length && (
            <div className="panel empty-day">
              <CalendarDays size={32} />
              <h2>Belum ada jadwal</h2>
              <p>Pilih tanggal dan tambah jadwal belajar pertamamu.</p>
            </div>
          )}
          {visible.map((s) => {
            const cat = categories.find((c) => c.id === s.categoryId)!;
            const date = view === "day" ? day : s.date;
            const start = startAt(s, zone, date);
            const end = start?.add({ minutes: s.minutes });
            return (
              <article className="panel plan" key={s.id}>
                <div className="plan-time">
                  <strong>{s.time}</strong>
                  {end && (
                    <span>
                      {end.toPlainTime().toString({ smallestUnit: "minute" })}
                      {end.toPlainDate().toString() !== date ? " +1" : ""}
                    </span>
                  )}
                </div>
                <div className="plan-body" style={{ borderColor: cat.color }}>
                  <span className="plan-category">
                    {cat.name} · {s.minutes} mnt
                  </span>
                  <h3>{s.subject}</h3>
                  <div className="plan-meta">
                    <span>
                      <Repeat2 size={14} />
                      {frequencies[s.repeat]}
                    </span>
                    <span>
                      <Bell size={14} />
                      {reminderText(s.reminder)}
                    </span>
                  </div>
                  {view === "all" && (
                    <small>
                      {s.date}
                      {s.until ? " – " + s.until : ""}
                    </small>
                  )}
                </div>
                <div className="plan-actions">
                  {!demo && (
                    <button
                      onClick={() => open({ mode: "export", schedule: s })}
                      aria-label={"Google Calendar untuk " + s.subject}
                    >
                      <CalendarPlus size={17} /> Google Calendar
                    </button>
                  )}
                  <button
                    aria-label={"Edit jadwal " + s.subject}
                    onClick={() => open({ mode: "edit", schedule: s })}
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    aria-label={"Hapus jadwal " + s.subject}
                    onClick={() => open({ mode: "delete", schedule: s })}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            );
          })}
          <p className="plan-note">
            <Bell size={17} />
            {demo
              ? "Pengingat dan ekspor Google Calendar tersedia di mode pribadi."
              : "Pengingat muncul selama aplikasi terbuka. Untuk notifikasi saat aplikasi ditutup, tambahkan jadwal ke Google Calendar dan periksa notifikasinya."}
          </p>
        </section>
      </div>
      {selection && (
        <ScheduleDialog
          selection={selection}
          state={state}
          close={() => open(null)}
          saved={(text, date) => {
            notify(text);
            if (date) select(date);
          }}
        />
      )}
      {message && (
        <div className="notices">
          <div className="toast" role="status">
            {message}
          </div>
        </div>
      )}
    </>
  );
}
export default function SchedulePage() {
  const state = useStudy();
  return state.status === "ready" ? (
    <Agenda state={state} />
  ) : (
    <p role="status">
      {state.status === "loading"
        ? "Memuat jadwal…"
        : "Periksa data di Ringkasan."}
    </p>
  );
}
