"use client";
import { useRef, useState, useEffect } from "react";
import {
  BookOpen,
  Check,
  Clock3,
  Coffee,
  Pause,
  Play,
  Square,
  Timer,
  TimerReset,
  X,
} from "lucide-react";
import { useStudy } from "@/providers/study-provider";
import type { StudyData, TimerState } from "@/domain/study";
import { duration, localDay } from "@/features/dashboard/statistics";
import { Selector } from "@/components/ui/selector";
import { useTimer } from "@/features/timer/controller";
import {
  planned,
  displaySeconds,
  elapsedMs,
  clock,
} from "@/features/timer/model";
import "./focus.css";

const phases = [
  ["focus", "Fokus"],
  ["short-break", "Jeda singkat"],
  ["long-break", "Jeda panjang"],
] as const;

function Dial({
  seconds,
  ratio,
  caption,
}: {
  seconds: number;
  ratio: number;
  caption: string;
}) {
  return (
    <div className="dial">
      <svg viewBox="0 0 300 300" aria-hidden="true">
        <circle cx="150" cy="150" r="142" stroke="#ffffff26" strokeWidth="6" />
        <circle
          cx="150"
          cy="150"
          r="142"
          pathLength="1"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={ratio + " 1"}
          transform="rotate(-90 150 150)"
        />
        {Array.from({ length: 60 }, (_, i) => (
          <path
            key={i}
            d={i % 5 ? "M150 21v4" : "M150 20v9"}
            stroke={i % 5 ? "#ffffff40" : "#ffffff98"}
            strokeWidth="1.5"
            transform={"rotate(" + i * 6 + " 150 150)"}
          />
        ))}
      </svg>
      <div role="timer" className={seconds >= 3600 ? "long-clock" : ""}>
        {clock(seconds)}
      </div>
      <span>{caption}</span>
    </div>
  );
}

function Focus({ data }: { data: StudyData }) {
  const t = data.activeTimer;
  const { now, start, run, busy } = useTimer();
  const [mode, setMode] = useState<TimerState["mode"]>(t?.mode ?? "pomodoro");
  const [phase, setPhase] = useState<TimerState["phase"]>(t?.phase ?? "focus");
  const [topic, setTopic] = useState(t?.subject ?? "");
  const available = data.categories.filter(
    (c) => !c.isArchived || c.id === t?.categoryId,
  );
  const [category, setCategory] = useState(
    t?.categoryId ?? available[0]?.id ?? "",
  );
  const cancel = useRef<HTMLDialogElement>(null);
  const pendingCancel = useRef<TimerState | null>(null);
  useEffect(() => {
    if (t !== pendingCancel.current) cancel.current?.close();
  }, [t]);
  const currentMode = t?.mode ?? mode;
  const currentPhase = t?.phase ?? (mode === "stopwatch" ? "focus" : phase);
  const isBreak = currentPhase !== "focus";
  const paused = t?.status === "paused";
  const goal =
    t?.plannedSeconds ??
    planned({ mode: currentMode, phase: currentPhase }, data.settings);
  const seconds = t ? displaySeconds(t, now) : (goal ?? 0);
  const label = phases.find(([id]) => id === currentPhase)![1];
  const readyToFinish = t && (isBreak || elapsedMs(t, now) >= 1000);
  const today = localDay(new Date(now), data.settings.timezone);
  const rows = data.sessions.filter((s) => s.date === today);
  const todaySeconds = rows.reduce((sum, s) => sum + s.durationSeconds, 0);
  const Icon = isBreak ? Coffee : BookOpen;
  const selected = t?.categoryId ?? category;
  return (
    <>
      <div className="session-heading focus-heading">
        <h1>Fokus</h1>
        {t ? (
          <span className="mode-label">
            <Timer size={17} />
            {currentMode === "pomodoro" ? "Pomodoro" : "Stopwatch"}
          </span>
        ) : (
          <Selector
            label="Mode timer"
            value={mode}
            options={
              [
                ["pomodoro", "Pomodoro"],
                ["stopwatch", "Stopwatch"],
              ] as const
            }
            choose={setMode}
          />
        )}
      </div>
      <div className="focus-grid">
        <section aria-label="Timer belajar" className="timer-stage">
          {currentMode === "pomodoro" && !t ? (
            <div className="phases" role="group" aria-label="Fase Pomodoro">
              {phases.map(([id, name]) => (
                <button
                  key={id}
                  aria-pressed={phase === id}
                  onClick={() => setPhase(id)}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : (
            <div className="timer-status">
              <span />
              {t
                ? paused
                  ? "Dijeda"
                  : isBreak
                    ? "Sedang istirahat"
                    : "Sedang fokus"
                : "Siap mulai"}
            </div>
          )}
          <Dial
            seconds={seconds}
            ratio={goal ? seconds / goal : (seconds % 60) / 60}
            caption={currentMode === "stopwatch" ? "Stopwatch" : label}
          />
          <div className="timer-controls">
            {!t ? (
              <button
                className="start"
                disabled={busy || !available.length}
                type="submit"
                form="study-setup"
              >
                <Play size={18} fill="currentColor" />
                {isBreak ? "Mulai jeda" : "Mulai fokus"}
              </button>
            ) : (
              <>
                <button
                  title="Batalkan timer"
                  aria-label="Batalkan timer"
                  disabled={busy}
                  onClick={() => {
                    pendingCancel.current = t;
                    cancel.current?.showModal();
                  }}
                >
                  <TimerReset size={20} />
                </button>
                <button
                  className="start"
                  disabled={busy}
                  onClick={() => run(paused ? "resume" : "pause", t)}
                >
                  {paused ? (
                    <Play size={18} />
                  ) : (
                    <Pause size={18} fill="currentColor" />
                  )}
                  {paused ? "Lanjutkan" : "Jeda"}
                </button>
                <button
                  disabled={busy || !readyToFinish}
                  onClick={() => run("finish", t)}
                >
                  <Square size={15} fill="currentColor" />
                  Selesai
                </button>
              </>
            )}
          </div>
        </section>
        <div className="focus-side">
          <section className="panel">
            <h2>
              <Icon size={19} />
              {isBreak ? "Istirahat" : "Detail sesi"}
            </h2>
            <form
              id="study-setup"
              onSubmit={(e) => {
                e.preventDefault();
                if (!t && !busy)
                  start({
                    mode: currentMode,
                    phase: currentPhase,
                    categoryId:
                      available.find((c) => c.id === category)?.id ??
                      available[0]?.id,
                    subject: isBreak
                      ? label
                      : topic.trim() || "Belajar mandiri",
                  });
              }}
            >
              {!isBreak && (
                <>
                  <label>
                    Topik
                    <input
                      disabled={!!t}
                      value={t?.subject ?? topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="Belajar mandiri"
                    />
                  </label>
                  <label>
                    Kategori
                    <select
                      disabled={!!t}
                      value={selected}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      {available.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <p>
                <Check size={16} />
                {!available.length
                  ? "Aktifkan kategori untuk memulai."
                  : isBreak
                    ? "Waktu istirahat tidak masuk ke log belajar."
                    : goal
                      ? "Sesi tersimpan otomatis saat waktu habis atau kamu pilih Selesai."
                      : "Pilih Selesai untuk menyimpan waktu belajar."}
              </p>
            </form>
          </section>
          <section className="panel today-card">
            <h2>
              <Clock3 size={19} />
              Hari ini
            </h2>
            <div>
              <strong>{duration(todaySeconds)}</strong>
              <span>{rows.length} sesi</span>
            </div>
          </section>
        </div>
      </div>
      <dialog
        ref={cancel}
        aria-labelledby="cancel-title"
        className="cancel-timer"
      >
        <form method="dialog">
          <button aria-label="Tutup">
            <X size={18} />
          </button>
          <h2 id="cancel-title">Batalkan timer?</h2>
          <p>Sesi yang dibatalkan sebelum waktu habis tidak akan disimpan.</p>
          <button
            className="discard"
            onClick={() => {
              if (t && t === pendingCancel.current) run("cancel", t);
            }}
          >
            Batalkan timer
          </button>
        </form>
      </dialog>
    </>
  );
}
export default function Page() {
  const state = useStudy();
  if (state.status !== "ready")
    return (
      <p role="status">
        {state.status === "loading"
          ? "Memuat timer…"
          : "Buka Ringkasan untuk memeriksa data belajar."}
      </p>
    );
  return <Focus data={state.data} />;
}
