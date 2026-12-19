"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { chime, enableAudio } from "./sound";
import { studyPath, useDemo, useStudy } from "@/providers/study-provider";
import Link from "next/link";
import { Pause, Timer, X } from "lucide-react";
import {
  due,
  clock,
  displaySeconds,
  type Setup,
  type TimerAction,
} from "./model";
import type { TimerState } from "@/domain/study";

type Control = {
  now: number;
  busy: boolean;
  run: (
    action: Exclude<TimerAction["action"], "start">,
    timer: TimerState,
  ) => void;
  start: (setup: Setup) => void;
};
const Context = createContext<Control | null>(null);
export function useTimer() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing timer context");
  return value;
}

export function TimerProvider({ children }: { children: ReactNode }) {
  const state = useStudy();
  const timer = state.status === "ready" ? state.data.activeTimer : null;
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState<{
    timer: TimerState | null;
    text: string;
  } | null>(null);
  const error = failure?.timer === timer ? failure.text : "";
  function setError(text: string) {
    setFailure(text ? { timer, text } : null);
  }
  const soundEnabled =
    state.status === "ready" && state.data.settings.soundEnabled;
  useEffect(() => {
    if (!soundEnabled || timer?.mode !== "pomodoro") return;
    const unlock = () => {
      void enableAudio();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [soundEnabled, timer?.mode]);
  const locked = useRef(false);
  const retryAfter = useRef<{ timer: TimerState; time: number } | null>(null);

  async function send(cmd: TimerAction) {
    if (state.status !== "ready" || locked.current) return;
    locked.current = true;
    if (
      state.data.settings.soundEnabled &&
      (cmd.action === "start" || cmd.action === "resume")
    )
      enableAudio();
    setBusy(true);
    try {
      await state.commit(cmd);
      if (
        state.data.settings.soundEnabled &&
        cmd.action !== "start" &&
        due(cmd.expected, cmd.now)
      )
        chime();
      setNow(cmd.now);
      setError("");
      retryAfter.current = null;
      if (
        cmd.action !== "start" &&
        (cmd.action === "finish" || due(cmd.expected, cmd.now))
      )
        setMessage(
          cmd.expected.phase === "focus"
            ? "Sesi fokus tersimpan"
            : "Istirahat selesai",
        );
      else setMessage("");
    } catch {
      if (cmd.action === "expire") {
        retryAfter.current = {
          timer: cmd.expected,
          time: performance.now() + 3000,
        };
        setError("Sesi belum tersimpan. Mencoba lagi secara otomatis.");
      } else
        setError(
          "Timer gagal diperbarui. Periksa penyimpanan dan status timer.",
        );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function run(action: Parameters<Control["run"]>[0], expected: TimerState) {
    void send({ kind: "timer", action, expected, now: Date.now() });
  }
  function start(setup: Setup) {
    void send({ kind: "timer", action: "start", setup, now: Date.now() });
  }

  useEffect(() => {
    if (!timer || timer.status !== "running") {
      const id = setInterval(() => setNow(Date.now()), 30000);
      return () => clearInterval(id);
    }
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 250);
    const initial = setTimeout(tick, 0);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      clearInterval(interval);
      clearTimeout(initial);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", tick);
    };
  }, [timer]);

  useEffect(() => {
    if (
      !timer ||
      timer.plannedSeconds === null ||
      timer.status !== "running" ||
      !due(timer, now) ||
      busy
    )
      return;
    const retry = retryAfter.current;
    const delay =
      retry?.timer === timer ? Math.max(0, retry.time - performance.now()) : 0;
    const timeout = setTimeout(() => run("expire", timer), delay);
    return () => clearTimeout(timeout);
  });
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(""), 4500);
    return () => clearTimeout(id);
  }, [message]);
  return (
    <Context.Provider value={{ now, busy, run, start }}>
      {children}
      {(error || message) && (
        <div className="timer-note" role={error ? "alert" : "status"}>
          {error || message}
          <button
            aria-label="Tutup pemberitahuan timer"
            onClick={() => {
              setMessage("");
              setError("");
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </Context.Provider>
  );
}

export function TimerIndicator() {
  const demo = useDemo();
  const state = useStudy();
  const { now } = useTimer();
  const timer = state.status === "ready" ? state.data.activeTimer : null;
  if (!timer) return null;
  const paused = timer.status === "paused";
  const Icon = paused ? Pause : Timer;
  return (
    <Link href={studyPath("/focus", demo)} className="live-timer" title={timer.subject}>
      <Icon size={16} />
      <span>
        {paused ? "Dijeda" : timer.phase === "focus" ? "Fokus" : "Istirahat"}
      </span>
      {clock(displaySeconds(timer, now))}
    </Link>
  );
}
