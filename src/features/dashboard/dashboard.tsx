import { useState, useEffect, useMemo } from "react";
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
  CalendarRange,
} from "lucide-react";
import type { Ready } from "@/providers/study-provider";
import { useAccount } from "@/providers/account";
import { greeting, dailyPlan } from "./personalization";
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
  const [number, setNumber] = useState(0);
  useEffect(() => {
    let frame: number;
    const start = performance.now();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function tick(now: number) {
      const t = reduce ? 1 : Math.max(0, Math.min((now - start) / 380, 1));
      setNumber(Math.round(value * (1 - (1 - t) ** 3)));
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
  const { account } = useAccount();
  const name = demo
    ? undefined
    : (data.settings.displayName ?? account?.username);
  const plan = dailyPlan(today, stats);
  const date = new Date(today).toLocaleDateString("id-ID", {
    timeZone: "UTC",
    day: "numeric",
    weekday: "long",
    month: "short",
    year: "numeric",
  });
  return (
    <>
      <div className="heading dashboard-heading">
        <div className="salutation">
          <time className="dash-date" dateTime={today}>
            <CalendarDays size={14} aria-hidden />
            {date}
          </time>
          <h1>{greeting(now, data.settings.timezone, name)}</h1>
          <p>{plan.message}</p>
        </div>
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
          <div className="plan-row">
            <Link
              href={studyPath(
                plan.remaining >= 1440 ? "/settings" : "/focus",
                demo,
              )}
              className="daily-plan"
              aria-describedby="plan-hint"
            >
              <Play size={15} aria-hidden />
              {plan.remaining >= 1440 ? "Tinjau target" : "Mulai fokus"}
            </Link>
            <span className="plan-hint" id="plan-hint">
              {week >= target
                ? "Sesi tambahan"
                : !plan.remaining
                  ? "Porsi hari ini terpenuhi"
                  : plan.remaining >= 1440
                    ? "Sesuaikan target mingguan"
                    : "Hari ini · " + duration(plan.remaining * 60) + " lagi"}
            </span>
          </div>
        </section>
        <Countdown data={data} commit={commit} today={today} />
      </div>
      <div className="metrics">
        <div>
          <Clock3 />
          <span>Hari ini</span>
          <strong>{duration(stats.daily.get(today)?.seconds ?? 0)}</strong>
        </div>
        <div>
          <CalendarRange />
          <span>Bulan ini</span>
          <strong>{duration(month)}</strong>
        </div>
        <div>
          <BookOpen />
          <span>Sesi minggu ini</span>
          <strong>
            <Counter key={count} value={count} /> sesi
          </strong>
        </div>
        <div>
          <Flame />
          <span>Streak</span>
          <strong>
            <Counter key={streak} value={streak} /> hari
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
          <h2>
            {data.sessions.length
              ? "Belum ada sesi dalam rentang ini"
              : "Belum ada sesi belajar"}
          </h2>
          <p>
            {data.sessions.length
              ? "Pilih rentang lain untuk mencari aktivitas sebelumnya."
              : "Grafik aktivitas dan pembagian waktu akan muncul setelah sesi pertama tercatat."}
          </p>
          {!demo && !data.sessions.length && !data.activeTimer && (
            <Link className="demo-link demo-start" href={studyPath("/", true)}>
              <Play size={16} aria-hidden /> Coba demo interaktif
            </Link>
          )}
        </section>
      )}
      {stats.daily.size > 0 && (
        <Analytics data={data} today={today} daily={stats.daily} />
      )}
    </>
  );
}
