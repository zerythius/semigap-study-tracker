import { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import { studyPath, useDemo } from "@/providers/study-provider";
import { AddSession } from "@/features/sessions/actions";
import {
  Play,
  CalendarDays,
  Target,
  Flame,
  BookOpen,
  Clock3,
} from "lucide-react";
import type { Ready } from "@/providers/study-provider";
import { Countdown } from "./countdown";
import { Analytics } from "./analytics";
import "./dashboard.css";
import { duration, localDay, summarize } from "./statistics";
import dynamic from "next/dynamic";
import { Selector } from "@/components/ui/selector";

const Charts = dynamic(() => import("./charts").then((m) => m.Charts), {
  ssr: false,
  loading: () => (
    <div className="charts chart-loading" role="status">
      <div className="panel">Memuat grafik…</div>
      <div className="panel" aria-hidden />
    </div>
  ),
});

function Counter({ value }: { value: number }) {
  const displayed = useRef(0);
  const [number, setNumber] = useState(0);
  useEffect(() => {
    const from = displayed.current;
    if (from === value) return;
    let frame: number;
    const start = performance.now();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function tick(now: number) {
      const t = reduce ? 1 : Math.max(0, Math.min((now - start) / 380, 1));
      displayed.current = Math.round(value + (from - value) * (1 - t) ** 3);
      setNumber(displayed.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <>
      <span aria-hidden>{number}</span>
      <span className="sr-only">{value}</span>
    </>
  );
}

export function Dashboard({ data, commit }: Pick<Ready, "data" | "commit">) {
  const demo = useDemo();
  const [range, setRange] = useState<7 | 30>(7);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const interval = setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", update);
    };
  }, []);
  const today = localDay(now, data.settings.timezone);
  const stats = useMemo(
    () => summarize(data, today, range),
    [data, today, range],
  );
  const { week, target, month, streak, count } = stats;
  const hasSessions = data.sessions.length > 0;
  const focusLink = !data.activeTimer && (
    <Link
      className="focus-shortcut"
      href={studyPath("/focus", demo)}
      aria-label="Mulai fokus"
      title="Mulai fokus"
    >
      <Play size={16} aria-hidden /> <span>Mulai fokus</span>
    </Link>
  );
  const date = new Date(today).toLocaleDateString("id-ID", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return (
    <>
      <div className="heading dash-heading">
        <h1>Ringkasan</h1>
        <span className="dash-date">
          <CalendarDays size={17} />
          {date}
        </span>
        {hasSessions && focusLink}
        <AddSession />
      </div>
      <div className="overview-banner">
        <section className="hero" aria-label="Target mingguan">
          <h2>
            <Target size={20} />
            Target mingguan
          </h2>
          <div className="total">
            <strong>{duration(week)}</strong> / {duration(target)}
          </div>
          <div className="goal">
            <progress
              value={Math.min(week, target)}
              max={target}
              aria-label="Progres mingguan"
            />
            <div>
              <span>
                {week >= target
                  ? "Target tercapai"
                  : duration(target - week) + " lagi untuk mencapai target"}
              </span>
              <b>{Math.floor((week * 100) / target)}%</b>
            </div>
          </div>
        </section>
        <Countdown data={data} commit={commit} today={today} />
      </div>
      {!hasSessions ? (
        <section
          className="panel first-session"
          aria-labelledby="first-session-title"
        >
          <h2 id="first-session-title">Belum ada sesi belajar</h2>
          <p>
            {data.activeTimer
              ? "Selesaikan sesi di halaman Fokus untuk melihat progres pertamamu."
              : "Mulai timer untuk mencatat waktu otomatis, atau pilih Tambah sesi jika kamu sudah belajar."}
          </p>
          {!data.activeTimer && (
            <div>
              {focusLink}
              {!demo && (
                <Link className="demo-link" href={studyPath("/", true)}>
                  Coba demo interaktif
                </Link>
              )}
            </div>
          )}
        </section>
      ) : (
        <>
          <div className="metrics">
            <div>
              <Clock3 />
              <span>Bulan ini</span>
              <strong>
                <span className="long-duration">{duration(month)}</span>
                <span className="short-duration" aria-hidden>
                  {duration(month, true)}
                </span>
              </strong>
            </div>
            <div>
              <BookOpen />
              <span>Minggu ini</span>
              <strong>
                <Counter value={count} /> sesi
              </strong>
            </div>
            <div>
              <Flame />
              <span>Streak</span>
              <strong>
                <Counter value={streak} /> hari
              </strong>
            </div>
          </div>
          <div className="chart-heading">
            <h2>Tren belajar</h2>
            <Selector
              label="Rentang grafik"
              options={
                [
                  [7, "7 hari"],
                  [30, "30 hari"],
                ] as const
              }
              value={range}
              choose={setRange}
            />
          </div>
          {stats.total ? (
            <Charts stats={stats} />
          ) : (
            <section className="panel" role="status">
              <h2>Belum ada sesi dalam rentang ini</h2>
              <p>
                {range === 7
                  ? "Pilih 30 hari untuk melihat aktivitas sebelumnya."
                  : "Lihat riwayat lengkap di halaman Sesi."}
              </p>
            </section>
          )}
        </>
      )}
      {stats.daily.size > 0 && (
        <Analytics data={data} today={today} daily={stats.daily} />
      )}
    </>
  );
}
