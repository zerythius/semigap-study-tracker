import { hoursTotal, target } from "./preview-data";
import { CalendarDays, Target } from "lucide-react";
import { PreviewCharts } from "./preview-charts";

export default function Home() {
  return (
    <>
      <div className="heading">
        <h1>Ringkasan</h1>
        <span>
          <CalendarDays size={17} /> 14–20 Des 2026
        </span>
      </div>
      <section className="hero" aria-label="Target mingguan">
        <h2>
          <Target size={20} />
          Target mingguan
        </h2>
        <div className="total">
          <strong>{hoursTotal}</strong> / {target} jam
        </div>
        <div className="goal">
          <progress value={hoursTotal} max={target} aria-label="Jam belajar" />
          <div>
            <span>{target - hoursTotal} jam lagi untuk mencapai target</span>
            <b>{Math.round((hoursTotal / target) * 100)}%</b>
          </div>
        </div>
      </section>
      <PreviewCharts />
    </>
  );
}
