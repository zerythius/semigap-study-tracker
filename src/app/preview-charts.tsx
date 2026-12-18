"use client";

import { useState } from "react";
import { Panel } from "@/components/ui/panel";

import { categories, hoursTotal as total } from "./preview-data";

const days = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const metrics = [
  { label: "Jam", values: [3, 2, 4, 2.5, 5, 3, 1.5] },
  { label: "Sesi", values: [4, 3, 5, 3, 4, 2, 1] },
];
const ticks = [6, 4, 2, 0];

export function PreviewCharts() {
  const [index, setIndex] = useState(0);
  const metric = metrics[index];

  const switcher = (
    <div className="switcher" role="group" aria-label="Satuan aktivitas">
      <i style={{ transform: "translateX(" + index * 100 + "%)" }} />
      {metrics.map(({ label }, i) => (
        <button
          key={label}
          aria-pressed={index === i}
          onClick={() => setIndex(i)}
        >
          {label}
        </button>
      ))}
    </div>
  );
  return (
    <div className="charts">
      <Panel title="Aktivitas belajar" action={switcher}>
        <div className="plot">
          {ticks.map((n) => (
            <div className="gridline" aria-hidden="true" key={n}>
              {n}
            </div>
          ))}
          <div className="columns">
            {days.map((day, i) => {
              const value = metric.values[i];
              return (
                <div key={day} className="column">
                  <div
                    className="bar"
                    style={{ height: (value / ticks[0]) * 100 + "%" }}
                  >
                    <span>
                      {value.toLocaleString("id-ID")}
                      <span className="sr-only"> {metric.label}</span>
                    </span>
                  </div>
                  <span className="day">{day}</span>
                </div>
              );
            })}
          </div>
        </div>
      </Panel>
      <Panel title="Waktu per kategori">
        <div className="distribution">
          <div className="donut">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              {categories.map(([name, hours, color], i) => {
                const prior = categories
                  .slice(0, i)
                  .reduce((sum, [, n]) => sum + n, 0);
                return (
                  <circle
                    key={name}
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke={color}
                    strokeWidth="11"
                    pathLength={total}
                    strokeDasharray={`${hours - 0.16} ${total}`}
                    strokeDashoffset={-prior}
                  />
                );
              })}
            </svg>
            <strong>{total}</strong> jam
          </div>
          <ul>
            {categories.map(([name, hours, color]) => (
              <li key={name}>
                <i style={{ background: color }} />
                {name}
                <b>{hours} jam</b>
              </li>
            ))}
          </ul>
        </div>
      </Panel>
    </div>
  );
}
