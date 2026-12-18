import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Panel } from "@/components/ui/panel";
import { duration, type Summary } from "./statistics";

export function Selector<T extends string | number>({
  label,
  options,
  value,
  choose,
}: {
  label: string;
  options: readonly [readonly [T, string], readonly [T, string]];
  value: T;
  choose: (i: T) => void;
}) {
  const index = options.findIndex(([id]) => id === value);
  return (
    <div className="switcher" role="group" aria-label={label}>
      <i style={{ transform: "translateX(" + index * 100 + "%)" }} />
      {options.map(([id, option], i) => (
        <button
          key={option}
          aria-pressed={index === i}
          onClick={() => choose(id)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
const tick = { fill: "#acb3bd", fontSize: 12 };
const dayName = new Intl.DateTimeFormat("id-ID", {
  timeZone: "UTC",
  weekday: "short",
});
const dateName = new Intl.DateTimeFormat("id-ID", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});
const tooltip = {
  background: "#15191e",
  border: "1px solid #464e59",
  borderRadius: 12,
  color: "#fff",
};

export function Charts({ stats }: { stats: Summary }) {
  const [metric, setMetric] = useState<"hours" | "sessions">("hours");
  const isCount = metric === "sessions";
  const [selected, select] = useState<string | null>(null);
  const { days, categories, total } = stats;
  const active = categories.find((c) => c.id === selected);
  const unit = isCount ? "Sesi" : "Jam";
  const toggle = (id: string) => select(id === selected ? null : id);
  return (
    <div className="charts">
      <Panel
        title="Aktivitas belajar"
        action={
          <Selector
            label="Satuan aktivitas"
            options={
              [
                ["hours", "Jam"],
                ["sessions", "Sesi"],
              ] as const
            }
            value={metric}
            choose={setMetric}
          />
        }
      >
        <div className="activity">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={days.map((day) => ({ ...day, hours: day.seconds / 3600 }))}
              margin={{ top: 14, left: 0, right: 8, bottom: 0 }}
            >
              <CartesianGrid
                stroke="#333840"
                strokeDasharray="4 4"
                vertical={false}
              />
              <XAxis
                dataKey="date"
                tick={tick}
                axisLine={false}
                tickLine={false}
                tickMargin={10}
                tickFormatter={(d) =>
                  days.length === 7
                    ? dayName.format(new Date(d))
                    : dateName.format(new Date(d))
                }
                minTickGap={12}
              />
              <YAxis
                width={38}
                tick={tick}
                axisLine={false}
                tickLine={false}
                allowDecimals={!isCount}
                tickFormatter={(n) =>
                  isCount
                    ? String(n)
                    : n.toLocaleString("id-ID", { maximumSignificantDigits: 2 })
                }
                domain={[0, "auto"]}
              />
              <Tooltip
                cursor={{ fill: "#ffffff08" }}
                contentStyle={tooltip}
                itemStyle={{ color: "#f4f4f5" }}
                isAnimationActive={false}
                labelFormatter={(d) => dateName.format(new Date(String(d)))}
                formatter={(n) => [
                  isCount ? String(n) : duration(Math.round(Number(n) * 3600)),
                  isCount ? "Sesi" : "Waktu",
                ]}
              />
              <Bar
                name={unit}
                dataKey={metric}
                fill="var(--color-accent)"
                maxBarSize={36}
                radius={[5, 5, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <Panel title="Waktu per kategori">
        <div className="distribution">
          <div className="donut">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categories.map((c) => ({
                    ...c,
                    opacity: active && active.id !== c.id ? 0.42 : 1,
                  }))}
                  dataKey="seconds"
                  nameKey="name"
                  innerRadius="74%"
                  outerRadius="98%"
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={Math.min(3, 30 / categories.length)}
                  stroke="none"
                  isAnimationActive={false}
                  onClick={(_, i) => toggle(categories[i].id)}
                />
                <Tooltip
                  contentStyle={tooltip}
                  itemStyle={{ color: "#f4f4f5" }}
                  isAnimationActive={false}
                  formatter={(n) => duration(Number(n))}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="center-label" aria-live="polite">
              <strong>
                {active
                  ? Math.round((active.seconds / total) * 100) + "%"
                  : duration(total)}
              </strong>
              <span>{active?.name ?? "Total"}</span>
            </div>
          </div>
          <ul>
            {categories.map((c) => (
              <li key={c.id}>
                <button
                  aria-pressed={active?.id === c.id}
                  onClick={() => toggle(c.id)}
                >
                  <i style={{ background: c.fill }} />
                  <span>{c.name}</span>
                  <b>{duration(c.seconds)}</b>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Panel>
    </div>
  );
}
