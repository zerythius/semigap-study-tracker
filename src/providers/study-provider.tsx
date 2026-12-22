"use client";

import {
  Suspense,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  applyChange,
  SessionConflict,
  type Change,
} from "@/features/sessions/model";
import { transition, type TimerAction } from "@/features/timer/model";
import { configure, type SettingsAction } from "@/features/settings/model";
import {
  changeSchedule,
  type ScheduleAction,
} from "@/features/schedule/change";
import { newStudyData } from "@/domain/defaults";
import type { StudyData } from "@/domain/study";
import {
  LocalStorageRepository,
  storageKey,
  StorageConflict,
} from "@/storage/local-storage";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { AccountBoundary, AccountContext } from "./account";
import { CloudError, type CloudRepository } from "../storage/cloud";
import { DemoRepository } from "@/storage/demo";
import {
  UnreadableStudyData,
  type StudyRepository,
} from "@/storage/repository";

export type Ready = {
  status: "ready";
  data: StudyData;
  commit: (
    change: Change | TimerAction | SettingsAction | ScheduleAction,
  ) => Promise<void>;
};
type State = { status: "loading" } | Ready | { status: "error"; raw?: string };
const StudyContext = createContext<State>({ status: "loading" });
export function useStudy() {
  return useContext(StudyContext);
}

export function StudyProvider({
  children,
  enabled,
}: {
  children: ReactNode;
  enabled: boolean;
}) {
  return (
    <Suspense fallback={<main role="status">Memuat aplikasi…</main>}>
      <ModeBoundary enabled={enabled}>{children}</ModeBoundary>
    </Suspense>
  );
}

const DemoContext = createContext(false);
export function useDemo() {
  return useContext(DemoContext);
}

export function studyPath(path: string, demo: boolean) {
  return demo ? path + "?demo=1" : path;
}

const ManagedBoundary = dynamic(
  () => import("./managed").then((m) => m.ManagedBoundary),
  { ssr: false },
);

function ModeBoundary({
  children,
  enabled,
}: {
  children: ReactNode;
  enabled: boolean;
}) {
  const demo = useSearchParams().get("demo") === "1";
  const previous = useRef(demo);
  useEffect(() => {
    if (previous.current !== demo) {
      document.getElementById(demo ? "demo-notice" : "content")?.focus();
      previous.current = demo;
    }
  }, [demo]);
  // A mode change also discards drafts, undo callbacks and timer effects.
  return (
    <DemoContext.Provider value={demo}>
      {demo || !enabled ? (
        <Store key={demo ? "demo" : "local"}>{children}</Store>
      ) : process.env.NEXT_PUBLIC_SEMIGAP_PLATFORM === "managed" ? (
        <ManagedBoundary>
          {(cloud) => <Store cloud={cloud}>{children}</Store>}
        </ManagedBoundary>
      ) : (
        <AccountBoundary>
          {(cloud) => <Store cloud={cloud}>{children}</Store>}
        </AccountBoundary>
      )}
    </DemoContext.Provider>
  );
}

function Store({
  children,
  cloud,
}: {
  children: ReactNode;
  cloud?: CloudRepository | null;
}) {
  const [warning, warn] = useState("");
  const reload = useRef<() => Promise<void>>(async () => {});

  const demo = useDemo();
  const [state, setState] = useState<State>({ status: "loading" });
  const [dataset, setDataset] = useState(0);
  const writer = useRef<Ready["commit"] | null>(null);
  useEffect(() => {
    const replacements =
      !cloud && !demo && typeof BroadcastChannel === "function"
        ? new BroadcastChannel(storageKey + ":replacement")
        : null;
    if (replacements)
      replacements.onmessage = () => {
        setDataset((n) => n + 1);
        void refresh();
      };
    let revision = 0;
    let repository: StudyRepository | undefined = cloud ?? undefined;
    let latest: StudyData | undefined;
    let busy = false;
    let polling = false;
    function failed(error: unknown) {
      if (error instanceof CloudError && error.status === 401) {
        writer.current = null;
        window.location.reload();
      } else if (error instanceof CloudError && error.status === 413) {
        warn(
          "Data terlalu besar untuk akun. Ekspor cadangan JSON sebelum mengurangi data.",
        );
      } else warn("Sinkronisasi gagal. Periksa koneksi dan coba lagi.");
    }
    async function poll(force = false) {
      if (!cloud || (!force && (busy || polling)) || writer.current !== commit)
        return;
      polling = true;
      try {
        const generation = cloud.generation;
        const data = await cloud.poll();
        if (writer.current !== commit) return;
        if (data) {
          publish(data);
          if (cloud.generation !== generation) setDataset((n) => n + 1);
        }
        warn("");
      } catch (error) {
        if (writer.current === commit) failed(error);
      } finally {
        polling = false;
      }
    }
    function check() {
      if (document.visibilityState === "visible") void poll();
    }
    function publish(data: StudyData) {
      latest = data;
      setState({ status: "ready", data, commit });
    }
    async function commit(
      change: Change | TimerAction | SettingsAction | ScheduleAction,
    ) {
      if (!repository || !latest || busy || writer.current !== commit)
        throw new SessionConflict();
      const next =
        change.kind === "settings"
          ? configure(latest, change)
          : change.kind === "timer"
            ? transition(latest, change)
            : change.kind === "schedule"
              ? changeSchedule(latest, change)
              : applyChange(latest, change);
      const before = revision;
      busy = true;
      try {
        await repository.save(
          next,
          change.kind === "settings" && change.action === "import",
        );
        if (cloud) warn("");
        if (revision === before) publish(next);
        if (writer.current === commit) {
          // Clear old drafts and undo history only after replacement succeeds.
          if (change.kind === "settings" && change.action === "import") {
            setDataset((n) => n + 1);
            replacements?.postMessage("reset");
          }
        }
      } catch (error) {
        if (cloud) {
          if (error instanceof StorageConflict) {
            await poll(true);
            warn(
              "Data berubah di perangkat lain. Periksa versi terbaru sebelum mencoba lagi.",
            );
          } else failed(error);
        } else if (error instanceof StorageConflict) await refresh();
        throw error;
      } finally {
        busy = false;
      }
    }
    writer.current = commit;
    async function refresh() {
      const current = ++revision;
      latest = undefined;
      try {
        repository ??= demo
          ? new DemoRepository()
          : new LocalStorageRepository();
        const data = await repository.load();
        if (current === revision) publish(data ?? newStudyData());
      } catch (error) {
        if (current === revision)
          setState({
            status: "error",
            raw: error instanceof UnreadableStudyData ? error.raw : undefined,
          });
      }
    }
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) void refresh();
    }
    void refresh();
    if (cloud) {
      reload.current = poll;
      const interval = setInterval(check, 30000);
      document.addEventListener("visibilitychange", check);
      window.addEventListener("pageshow", check);
      return () => {
        writer.current = null;
        revision++;
        clearInterval(interval);
        document.removeEventListener("visibilitychange", check);
        window.removeEventListener("pageshow", check);
      };
    }
    if (!demo) window.addEventListener("storage", sync);
    window.addEventListener("pageshow", refresh);
    return () => {
      replacements?.close();
      writer.current = null;
      revision++;
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", refresh);
    };
  }, [demo, cloud]);
  return (
    <AccountContext.Provider
      value={{
        enabled: cloud !== undefined,
        account: cloud?.account,
        empty: cloud?.version === 0,
        warning,
        refresh: () => reload.current(),
      }}
    >
      <StudyContext.Provider key={dataset} value={state}>
        {children}
      </StudyContext.Provider>
    </AccountContext.Provider>
  );
}
