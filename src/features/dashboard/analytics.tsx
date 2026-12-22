import {
  useLayoutEffect,
  useRef,
  useMemo,
  useState,
  type KeyboardEvent,
} from "react";
import type { StudyData } from "@/domain/study";
import { analyze } from "./insights";
import { duration, type Summary } from "./statistics";

const dates = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const weekday = new Intl.DateTimeFormat("id-ID", {
  weekday: "short",
  timeZone: "UTC",
});
const month = new Intl.DateTimeFormat("id-ID", {
  month: "short",
  timeZone: "UTC",
});
const monthYear = new Intl.DateTimeFormat("id-ID", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
type Row = { seconds: number; sessions: number };
type Insights = ReturnType<typeof analyze>;

function detail(name: string, row: Row) {
  return `${name} · ${duration(row.seconds)} · ${row.sessions} sesi`;
}

// Keep a single tab stop in each chart. Heatmap columns run top to bottom.
function move(e: KeyboardEvent<HTMLButtonElement>, index: number, stride = 1) {
  const buttons = e.currentTarget.parentElement!.querySelectorAll("button");
  const offset: Record<string, number> = {
    ArrowLeft: -stride,
    ArrowRight: stride,
    ArrowUp: -1,
    ArrowDown: 1,
    Home: -index,
    End: buttons.length - 1 - index,
  };
  if (!(e.key in offset)) return;
  e.preventDefault();
  const button = buttons[index + offset[e.key]];
  if (button) {
    button.focus();
    button.click();
  }
}

function Heatmap({ days, today }: { days: Insights["days"]; today: string }) {
  const [choice, choose] = useState("");
  const selected =
    days.find((d) => d.date === choice && d.date <= today) ??
    days.find((d) => d.date === today)!;
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = grid.current!;
    el.scrollLeft = el.scrollWidth;
  }, [today]);
  const active = days.filter((d) => d.sessions).length;
  return (
    <section className="panel insight">
      <h3>Kalender belajar</h3>
      <p>{active} hari aktif dalam 12 pekan</p>
      <div
        ref={grid}
        className="heatmap"
        role="group"
        aria-label="Aktivitas harian"
      >
        {days.slice(0, 7).map((d) => (
          <span key={d.date}>{weekday.format(new Date(d.date))}</span>
        ))}
        {days.map((d, i) => {
          if (d.date > today) return <i key={d.date} aria-hidden />;
          const label = detail(dates.format(new Date(d.date)), d);
          return (
            <button
              key={d.date}
              aria-label={label}
              title={label}
              aria-pressed={selected === d}
              tabIndex={selected === d ? 0 : -1}
              data-level={d.level}
              onKeyDown={(e) => move(e, i, 7)}
              onClick={() => choose(d.date)}
            />
          );
        })}
      </div>
      <div className="heat-key">
        0 mnt{" "}
        {[0, 1, 2, 3, 4].map((n) => (
          <i key={n} data-level={n} />
        ))}{" "}
        2 jam+
      </div>
      <output>{detail(dates.format(new Date(selected.date)), selected)}</output>
    </section>
  );
}

type Bar = Row & { name: string; tick: string };
function Bars({
  rows,
  label,
  initial,
  hourly = false,
}: {
  rows: Bar[];
  label: string;
  initial: number;
  hourly?: boolean;
}) {
  const [choice, choose] = useState("");
  const selected = rows.find((row) => row.name === choice) ?? rows[initial];
  const max = Math.max(...rows.map((r) => r.seconds), 1);
  return (
    <>
      <div
        className={hourly ? "bars by-hour" : "bars"}
        role="group"
        aria-label={label}
      >
        {rows.map((row, i) => {
          const name = detail(row.name, row);
          return (
            <button
              key={row.name}
              title={name}
              aria-label={name}
              aria-pressed={row === selected}
              tabIndex={row === selected ? 0 : -1}
              onKeyDown={(e) => move(e, i)}
              onClick={() => choose(row.name)}
            >
              <span>
                <i
                  style={{
                    height: row.seconds
                      ? `max(5px, ${(row.seconds / max) * 100}%)`
                      : "2px",
                  }}
                />
              </span>
              <small>{row.tick}</small>
            </button>
          );
        })}
      </div>
      <output>{detail(selected.name, selected)}</output>
    </>
  );
}

export function Analytics({
  data,
  today,
  daily,
}: {
  data: StudyData;
  today: string;
  daily: Summary["daily"];
}) {
  const { days, months, hours, missing } = useMemo(
    () => analyze(data, today, daily),
    [data, today, daily],
  );
  const peak = hours.reduce((best, h) => (h.seconds > best.seconds ? h : best));
  const clock = (hour: number) => String(hour).padStart(2, "0");
  return (
    <section className="analytics" aria-label="Pola belajar">
      <div className="chart-heading">
        <h2>Pola belajar</h2>
      </div>
      <div className="charts">
        <Heatmap days={days} today={today} />
        <section className="panel insight">
          <h3>Tren bulanan</h3>
          <p>6 bulan hingga {dates.format(new Date(today))}</p>
          <Bars
            label="Durasi per bulan"
            initial={5}
            rows={months.map((m) => ({
              ...m,
              name: monthYear.format(new Date(m.date)),
              tick: month.format(new Date(m.date)),
            }))}
          />
        </section>
        <section className="panel insight hours">
          <h3>Durasi menurut jam mulai</h3>
          <p>30 hari terakhir · {data.settings.timezone}</p>
          {peak.seconds ? (
            <>
              <Bars
                label="Durasi per jam mulai"
                hourly
                initial={peak.hour}
                rows={hours.map((h) => ({
                  ...h,
                  name: `${clock(h.hour)}.00–${clock(h.hour)}.59`,
                  tick: clock(h.hour),
                }))}
              />
              <p>
                Seluruh durasi sesi dihitung pada jam mulai.
                {missing > 0 &&
                  ` ${missing} sesi tanpa jam mulai tidak disertakan.`}
              </p>
            </>
          ) : (
            <p className="hour-hint">
              Belum ada sesi dengan jam mulai dalam 30 hari terakhir. Gunakan
              Pomodoro atau stopwatch untuk merekam jam mulai.
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
