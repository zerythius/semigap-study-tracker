"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Download, RefreshCw } from "lucide-react";
import { startedOffline } from "./connectivity";
import "./pwa.css";

type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
type Status = "pending" | "ready" | "unavailable";
const Context = createContext<{
  offline: boolean;
  status: Status;
  standalone: boolean;
  install?: () => Promise<void>;
}>({ offline: false, status: "pending", standalone: false });

export function PwaProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("pending");
  const [prompt, setPrompt] = useState<InstallEvent>();
  const [standalone, setStandalone] = useState(false);
  const [waiting, setWaiting] = useState<ServiceWorker>();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let disposed = false;
    let registration: ServiceWorkerRegistration | undefined;
    const mode = matchMedia("(display-mode: standalone)");
    const installed = () => {
      setStandalone(true);
      setPrompt(undefined);
    };
    const display = () =>
      setStandalone(
        mode.matches ||
          Boolean(
            (navigator as Navigator & { standalone?: boolean }).standalone,
          ),
      );
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallEvent);
    };
    const connection = (event?: Event) =>
      setOffline(event ? !navigator.onLine : startedOffline());
    const update = () => {
      if (navigator.onLine && document.visibilityState === "visible")
        void registration?.update().catch(() => {});
    };
    const inspect = () => {
      const worker = registration?.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (disposed) return;
        if (worker.state === "installed" && navigator.serviceWorker.controller)
          setWaiting(worker);
        if (worker.state === "redundant" && !registration?.active)
          setStatus("unavailable");
      });
    };
    async function register() {
      if (
        process.env.NODE_ENV !== "production" ||
        !("serviceWorker" in navigator)
      ) {
        setStatus("unavailable");
        return;
      }
      try {
        registration = await navigator.serviceWorker.register("/sw.js", {
          updateViaCache: "none",
        });
        if (disposed) return;
        if (registration.waiting) setWaiting(registration.waiting);
        registration.addEventListener("updatefound", inspect);
        inspect();
        await navigator.serviceWorker.ready;
        if (!disposed) setStatus("ready");
      } catch {
        if (!disposed) setStatus("unavailable");
      }
    }
    connection();
    display();
    void register();
    mode.addEventListener("change", display);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", installed);
    document.addEventListener("visibilitychange", update);
    return () => {
      disposed = true;
      registration?.removeEventListener("updatefound", inspect);
      mode.removeEventListener("change", display);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", installed);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  async function install() {
    if (!prompt) return;
    setPrompt(undefined);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === "accepted") setStandalone(true);
    } catch {
      // A consumed browser prompt falls back to manual instructions.
    }
  }
  function refresh() {
    if (!waiting || waiting.state !== "installed") return location.reload();
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => location.reload(),
      { once: true },
    );
    waiting.postMessage("activate-update");
  }
  return (
    <Context.Provider
      value={{
        offline,
        status,
        standalone,
        install: prompt ? install : undefined,
      }}
    >
      {children}
      {waiting && !offline && (
        <section className="pwa-update" aria-label="Pembaruan aplikasi">
          <p role="status">
            Versi baru tersedia. Simpan perubahan sebelum memuat ulang.
          </p>
          <button onClick={refresh}>
            <RefreshCw size={16} />
            Perbarui aplikasi
          </button>
          <button onClick={() => setWaiting(undefined)}>Nanti</button>
        </section>
      )}
    </Context.Provider>
  );
}

export function InstallControl({ compact = false }: { compact?: boolean }) {
  const { install, standalone, status } = useContext(Context);
  if (compact && standalone) return null;
  const action =
    !standalone &&
    (install ? (
      <button type="button" className="pwa-install" onClick={install}>
        <Download size={17} aria-hidden /> Pasang Semigap
      </button>
    ) : (
      <details className="pwa-help">
        <summary>Cara memasang Semigap</summary>
        <p>
          Di Chrome, buka menu ⋮ lalu pilih Pasang aplikasi atau Tambahkan ke
          layar utama. Di Safari, pilih Bagikan lalu Tambah ke Layar Utama.
        </p>
      </details>
    ));
  if (compact) return <div className="pwa-entry">{action}</div>;
  return (
    <section className="panel pwa-card">
      <h2>
        <Download />
        Aplikasi Semigap
      </h2>
      <p role="status">
        {status === "ready"
          ? "Siap digunakan offline di perangkat ini."
          : status === "pending"
            ? "Menyiapkan akses offline…"
            : "Akses offline belum tersedia. Coba muat ulang saat terhubung."}
      </p>
      <p>
        Tanpa internet, buka data lokal. Catatan lokal terpisah dari akun dan
        tidak otomatis disinkronkan.
      </p>
      {action}
    </section>
  );
}

export function NetworkNotice({ account }: { account: boolean }) {
  const { offline } = useContext(Context);
  if (!offline) return null;
  return (
    <p className="offline-note" role="status">
      {account
        ? "Offline. Sambungkan internet sebelum menyimpan perubahan akun."
        : "Offline · Sesi tersimpan di perangkat ini tanpa sinkronisasi."}
    </p>
  );
}
