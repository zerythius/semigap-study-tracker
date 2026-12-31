"use client";
import { InstallControl } from "@/features/pwa/provider";
import { useEffect, useState } from "react";
import { Target, Timer, Volume2 } from "lucide-react";
import { useDemo, useStudy, type Ready } from "@/providers/study-provider";
import { duration, localDay, summarize } from "@/features/dashboard/statistics";
import {
  timerMinutes,
  SettingsError,
  type SettingsAction,
} from "@/features/settings/model";
import { Categories } from "@/features/settings/categories";
import { AccountPanel } from "@/features/settings/account-panel";
import { Backup } from "@/features/settings/backup";
import { enableAudio, chime } from "@/features/timer/sound";
import "./settings.css";

const zones = [
  "Asia/Jakarta",
  "Asia/Makassar",
  "Asia/Jayapura",
  "UTC",
  ...Intl.supportedValuesOf("timeZone"),
];
const durations = [
  ["pomodoroMinutes", "Fokus"],
  ["shortBreakMinutes", "Jeda singkat"],
  ["longBreakMinutes", "Jeda panjang"],
] as const;
function useSave(state: Ready) {
  const [result, setResult] = useState<{ error: boolean; text: string } | null>(
    null,
  );
  async function save(action: SettingsAction) {
    try {
      await state.commit(action);
      setResult({ error: false, text: "Perubahan tersimpan." });
    } catch (e) {
      setResult({
        error: true,
        text:
          e instanceof SettingsError
            ? e.message
            : "Gagal menyimpan. Periksa koneksi atau ruang penyimpanan.",
      });
    }
  }
  return {
    save,
    clear: () => setResult(null),
    message: result && (
      <p role={result.error ? "alert" : "status"}>{result.text}</p>
    ),
  };
}
function Goals({ state }: { state: Ready }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  const { data } = state;
  const stats = summarize(data, localDay(now, data.settings.timezone), 7);
  const { save, message, clear } = useSave(state);
  return (
    <section className="panel">
      <h2>
        <Target />
        Target mingguan
      </h2>
      <div className="goal-info">
        <strong>{duration(stats.week)}</strong> dari {duration(stats.target)}
      </div>
      <progress
        aria-label="Progres minggu ini"
        value={Math.min(stats.week, stats.target)}
        max={stats.target}
      />
      <form
        key={stats.start + ":" + stats.target}
        onChange={clear}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void save({
            kind: "settings",
            action: "goal",
            expected: data,
            week: stats.start,
            minutes:
              Number(form.get("hours")) * 60 + Number(form.get("minutes")),
            repeat: form.has("repeat"),
          });
        }}
      >
        <div className="settings-fields">
          <label>
            Jam
            <input
              type="number"
              min="0"
              max="168"
              name="hours"
              defaultValue={Math.floor(stats.target / 3600)}
              required
            />
          </label>
          <label>
            Menit
            <input
              type="number"
              min="0"
              max="59"
              name="minutes"
              defaultValue={(stats.target / 60) % 60}
              required
            />
          </label>
        </div>
        <label className="check">
          <input name="repeat" type="checkbox" />
          Jadikan target bawaan minggu berikutnya
        </label>
        <p>
          Target bawaan saat ini{" "}
          {duration(data.settings.defaultWeeklyTargetMinutes * 60)}.
        </p>
        <button className="save">Simpan target</button>
        {message}
      </form>
    </section>
  );
}
function Preferences({ state }: { state: Ready }) {
  const { data } = state;
  const s = data.settings;
  const { save, message, clear } = useSave(state);
  return (
    <section className="panel">
      <h2>
        <Timer />
        Pomodoro dan waktu
      </h2>
      <p>Durasi dalam menit berlaku mulai timer berikutnya.</p>
      <form
        key={JSON.stringify([
          s.timezone,
          s.weekStartsOn,
          s.soundEnabled,
          ...durations.map(([k]) => s[k]),
        ])}
        onChange={clear}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (f.has("soundEnabled")) enableAudio();
          void save({
            kind: "settings",
            action: "preferences",
            expected: data,
            values: {
              pomodoroMinutes: Number(f.get("pomodoroMinutes")),
              shortBreakMinutes: Number(f.get("shortBreakMinutes")),
              longBreakMinutes: Number(f.get("longBreakMinutes")),
              timezone: String(f.get("timezone")),
              weekStartsOn: f.get("weekStartsOn") === "0" ? 0 : 1,
              soundEnabled: f.has("soundEnabled"),
            },
          });
        }}
      >
        <div className="settings-fields durations">
          {durations.map(([key, title]) => (
            <label key={key}>
              {title}
              <input
                type="number"
                name={key}
                defaultValue={s[key]}
                min="1"
                max={timerMinutes(s[key]).maxValue ?? undefined}
                required
              />
            </label>
          ))}
        </div>
        <div className="settings-title">
          <label className="check">
            <input
              type="checkbox"
              name="soundEnabled"
              defaultChecked={s.soundEnabled}
            />
            Suara timer
          </label>
          <button
            type="button"
            className="plain"
            onClick={() => {
              void enableAudio().then(chime);
            }}
          >
            <Volume2 />
            Tes suara
          </button>
        </div>
        <div className="settings-fields">
          <label>
            Zona waktu
            <select name="timezone" defaultValue={s.timezone}>
              {Array.from(new Set([...zones, s.timezone])).map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </label>
          <label>
            Awal minggu
            <select name="weekStartsOn" defaultValue={s.weekStartsOn}>
              <option value="1">Senin</option>
              <option value="0">Minggu</option>
            </select>
          </label>
        </div>
        <p>Mengubah awal minggu dapat mengubah target yang ditampilkan.</p>
        <button className="save">Simpan pengaturan</button>
        {message}
      </form>
    </section>
  );
}
export default function Settings() {
  const demo = useDemo();
  const state = useStudy();
  if (state.status === "error")
    return (
      <>
        <h1>Pengaturan</h1>
        <div className="settings">
          <div>
            {!demo && <AccountPanel />}
            <p role="alert">Periksa data lokal di Ringkasan.</p>
          </div>
        </div>
      </>
    );
  if (state.status !== "ready")
    return (
      <p role="status">
        {state.status === "loading"
          ? "Memuat pengaturan…"
          : "Periksa data di Ringkasan."}
      </p>
    );
  return (
    <>
      <h1>Pengaturan</h1>
      <div className="settings">
        <div>
          {!demo && <AccountPanel state={state} />}
          <Goals state={state} />
          <Preferences state={state} />
        </div>
        <div>
          <InstallControl />
          <Categories state={state} />
          {!demo && <Backup state={state} />}
        </div>
      </div>
    </>
  );
}
