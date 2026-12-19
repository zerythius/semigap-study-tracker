"use client";

import {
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
import { newStudyData } from "@/domain/defaults";
import type { StudyData } from "@/domain/study";
import {
  LocalStorageRepository,
  storageKey,
  StorageConflict,
} from "@/storage/local-storage";
import { UnreadableStudyData } from "@/storage/repository";

export type Ready = {
  status: "ready";
  data: StudyData;
  commit: (change: Change | TimerAction | SettingsAction) => Promise<void>;
};
type State = { status: "loading" } | Ready | { status: "error"; raw?: string };
const StudyContext = createContext<State>({ status: "loading" });
export function useStudy() {
  return useContext(StudyContext);
}

export function StudyProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [dataset, setDataset] = useState(0);
  const writer = useRef<Ready["commit"] | null>(null);
  useEffect(() => {
    const replacements =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel(storageKey + ":replacement")
        : null;
    if (replacements)
      replacements.onmessage = () => {
        setDataset((n) => n + 1);
        void refresh();
      };
    let revision = 0;
    let repository: LocalStorageRepository | undefined;
    let latest: StudyData | undefined;
    let busy = false;
    function publish(data: StudyData) {
      latest = data;
      setState({ status: "ready", data, commit });
    }
    async function commit(change: Change | TimerAction | SettingsAction) {
      if (!repository || !latest || busy || writer.current !== commit)
        throw new SessionConflict();
      const next =
        change.kind === "settings"
          ? configure(latest, change)
          : change.kind === "timer"
            ? transition(latest, change)
            : applyChange(latest, change);
      const before = revision;
      busy = true;
      try {
        await repository.save(next);
        if (revision === before) publish(next);
        if (writer.current === commit) {
          // Clear old drafts and undo history only after replacement succeeds.
          if (change.kind === "settings" && change.action === "import") {
            setDataset((n) => n + 1);
            replacements?.postMessage("reset");
          }
        }
      } catch (error) {
        if (error instanceof StorageConflict) await refresh();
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
        repository ??= new LocalStorageRepository();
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
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", refresh);
    return () => {
      replacements?.close();
      writer.current = null;
      revision++;
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  return (
    <StudyContext.Provider key={dataset} value={state}>
      {children}
    </StudyContext.Provider>
  );
}
