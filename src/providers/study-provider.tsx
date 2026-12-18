"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { newStudyData } from "@/domain/defaults";
import type { StudyData } from "@/domain/study";
import { LocalStorageRepository, storageKey } from "@/storage/local-storage";
import { UnreadableStudyData } from "@/storage/repository";

type State =
  | { status: "loading" }
  | { status: "ready"; data: StudyData }
  | { status: "error"; raw?: string };
const StudyContext = createContext<State>({ status: "loading" });
export function useStudy() {
  return useContext(StudyContext);
}

export function StudyProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });
  useEffect(() => {
    let revision = 0;
    let repository: LocalStorageRepository | undefined;
    async function refresh() {
      const current = ++revision;
      try {
        repository ??= new LocalStorageRepository();
        const data = await repository.load();
        if (current === revision)
          setState({ status: "ready", data: data ?? newStudyData() });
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
      revision++;
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  return (
    <StudyContext.Provider value={state}>{children}</StudyContext.Provider>
  );
}
