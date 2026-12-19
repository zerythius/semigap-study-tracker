"use client";
import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { useStudy, useDemo } from "@/providers/study-provider";
import type { due } from "./calendar";

type Alert = ReturnType<typeof due>[number];
export function Reminders() {
  const state = useStudy();
  const demo = useDemo();
  const data = state.status === "ready" ? state.data : null;
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [dismissed, dismiss] = useState<string[]>([]);
  useEffect(() => {
    if (!data?.schedules.length || demo) return;
    let disposed = false;
    let interval: number | undefined;
    let refresh: (() => void) | undefined;
    void import("./calendar").then(({ due }) => {
      if (disposed) return;
      refresh = () => {
        const now = new Date();
        setAlerts(
          data.schedules.flatMap((s) => due(s, data.settings.timezone, now)),
        );
      };
      refresh();
      interval = window.setInterval(refresh, 15000);
      document.addEventListener("visibilitychange", refresh);
    });
    return () => {
      disposed = true;
      clearInterval(interval);
      if (refresh) document.removeEventListener("visibilitychange", refresh);
    };
  }, [data, demo]);
  if (!data?.schedules.length || demo) return null;
  return (
    <div className="alert-stack">
      {alerts
        .filter((a) => !dismissed.includes(a.id))
        .map((a) => (
          <div className="study-alert" key={a.id} role="status">
            <Bell size={18} aria-hidden />
            <div>
              <strong>{a.subject}</strong> · {a.time} ({data.settings.timezone})
              <br />
              {a.date}
            </div>
            <button
              aria-label={"Tutup pengingat " + a.subject}
              onClick={() => dismiss((v) => [...v, a.id])}
            >
              <X size={18} />
            </button>
          </div>
        ))}
    </div>
  );
}
