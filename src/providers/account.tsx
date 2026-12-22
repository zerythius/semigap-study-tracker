"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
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
export async function changeAccount(
  command: Extract<
    CloudRequest,
    { action: "login" | "register" | "logout" | "delete" }
  >,
) {
  await request(command);
  if (typeof BroadcastChannel === "function") {
    const channel = new BroadcastChannel(channelName);
    channel.postMessage("changed");
    channel.close();
  }
  window.location.reload();
}

export function AccountBoundary({
  children,
  fallback,
}: {
  fallback?: ReactNode;
  children: (repo: CloudRepository | null) => ReactNode;
}) {
  const [repo, setRepo] = useState<CloudRepository | null | "error">();
  useEffect(() => {
    let alive = true;
    const channel =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel(channelName)
        : null;
    if (channel) channel.onmessage = () => window.location.reload();
    void CloudRepository.connect().then(
      (result) => {
        if (alive) setRepo(result);
      },
      () => {
        if (alive) setRepo("error");
      },
    );
    return () => {
      alive = false;
      channel?.close();
    };
  }, []);
  useEffect(() => {
    if (repo !== undefined && repo !== "error")
      document.getElementById("content")?.focus({ preventScroll: true });
  }, [repo]);
  if (repo === undefined)
    return <main role="status">Memuat data belajar…</main>;
  if (repo === "error")
    return (
      <main>
        <h1>Akun belum bisa dimuat</h1>
        <p>Periksa koneksi internet. Data di perangkat tetap utuh.</p>
        <button className="back" onClick={() => location.reload()}>
          Coba lagi
        </button>
        <p>
          {fallback ?? (
            <button onClick={() => setRepo(null)}>
              Gunakan data lokal tanpa sinkronisasi
            </button>
          )}
        </p>
      </main>
    );
  return children(repo);
}
