"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { startedOffline } from "../features/pwa/connectivity";
import { storageKey } from "../storage/local-storage";
import type { Account } from "../domain/cloud";
import { CloudRepository, request } from "../storage/cloud";
import type { CloudRequest } from "../domain/cloud";

type Status = {
  enabled: boolean;
  account?: Account;
  empty: boolean;
  warning: string;
  refresh?: () => Promise<void>;
};
export const AccountContext = createContext<Status>({
  enabled: false,
  empty: false,
  warning: "",
});
export const useAccount = () => useContext(AccountContext);

const channelName = "semigap:account";
// A second BroadcastChannel in the same document receives our own messages.
// Keep registration on screen until its one-time code has been acknowledged.
const sender = typeof window === "undefined" ? null : crypto.randomUUID();
export async function changeAccount(
  command: Extract<
    CloudRequest,
    { action: "login" | "register" | "logout" | "delete" }
  >,
) {
  const result = await request(command);
  if (typeof BroadcastChannel === "function") {
    const channel = new BroadcastChannel(channelName);
    channel.postMessage({ sender });
    channel.close();
  }
  if (command.action === "register") return result;
  window.location.reload();
}

const offlineChoice = "semigap:local-visit";

export function AccountBoundary({
  children,
  signedOut,
}: {
  signedOut: (openLocal?: () => void) => ReactNode;
  children: (repo: CloudRepository | null) => ReactNode;
}) {
  const [local, setLocal] = useState(false);
  const [hasRecords, setHasRecords] = useState(false);
  const [repo, setRepo] = useState<CloudRepository | null | "error">();
  useEffect(() => {
    let alive = true;
    try {
      if (!startedOffline()) sessionStorage.removeItem(offlineChoice);
    } catch {
      // Storage restrictions must not prevent account access.
    }
    const channel =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel(channelName)
        : null;
    if (channel)
      channel.onmessage = (event) => {
        if (event.data?.sender !== sender) window.location.reload();
      };
    void CloudRepository.connect().then(
      (result) => {
        if (!alive) return;
        if (!result) {
          try {
            setHasRecords(localStorage.getItem(storageKey) !== null);
          } catch {
            // Storage may be blocked. Account access still works.
          }
        }
        setRepo(result);
      },
      () => {
        if (!alive) return;
        try {
          if (
            startedOffline() &&
            sessionStorage.getItem(offlineChoice) === "yes"
          )
            setLocal(true);
        } catch {
          // Ask again if the tab could not remember the choice.
        }
        setRepo("error");
      },
    );
    return () => {
      alive = false;
      channel?.close();
    };
  }, []);
  useEffect(() => {
    if (local || (repo && repo !== "error"))
      document.getElementById("content")?.focus({ preventScroll: true });
  }, [repo, local]);
  function openLocal() {
    try {
      sessionStorage.setItem(offlineChoice, "yes");
    } catch {
      // The current page still works without session storage.
    }
    setLocal(true);
  }
  if (local) return children(null);
  if (repo === null) return signedOut(hasRecords ? openLocal : undefined);
  if (repo === undefined)
    return <main role="status">Memuat data belajar…</main>;
  if (repo === "error")
    return (
      <main className="offline-gate">
        <h1>Akun belum bisa dimuat</h1>
        <p>Periksa koneksi internet. Data di perangkat tetap utuh.</p>
        <button className="back" onClick={() => location.reload()}>
          Coba lagi
        </button>
        <p>
          <button onClick={openLocal}>
            Gunakan data lokal tanpa sinkronisasi
          </button>
        </p>
      </main>
    );
  return children(repo);
}
