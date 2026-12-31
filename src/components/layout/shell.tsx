"use client";

import { NetworkNotice } from "@/features/pwa/provider";
import { useAccount } from "@/providers/account";
import { initials } from "@/features/settings/profile";
import { studyPath, useDemo, useStudy } from "@/providers/study-provider";
import { Reminders } from "@/features/schedule/reminders";
import { TimerIndicator } from "@/features/timer/controller";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  CalendarDays,
  FlaskConical,
  LogOut,
  Info,
  LayoutDashboard,
  Cloud,
  Monitor,
  PanelLeft,
  Settings2,
  Timer,
  X,
} from "lucide-react";

const routes = [
  { path: "/", title: "Ringkasan", icon: LayoutDashboard },
  { path: "/focus", title: "Fokus", icon: Timer },
  { path: "/schedule", title: "Jadwal", icon: CalendarDays },
  { path: "/sessions", title: "Sesi", icon: BookOpen },
  { path: "/settings", title: "Pengaturan", icon: Settings2 },
];

export function Shell({ children }: { children: ReactNode }) {
  const { account, warning } = useAccount();
  const demo = useDemo();
  const state = useStudy();
  const display =
    account &&
    ((state.status === "ready" && state.data.settings.displayName) ||
      account.username);
  const path = usePathname();
  const [compact, setCompact] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div className={compact ? "shell compact" : "shell"}>
      <a href="#content" className="skip">
        Lewati navigasi
      </a>
      <aside>
        <div className="brand">
          <span className="logo" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>Semigap</span>
        </div>
        <nav aria-label="Utama">
          {routes.map(({ path: url, title, icon: Icon }) => (
            <Link
              key={url}
              href={studyPath(url, demo)}
              // Account changes reload settings. Avoid starting speculative
              // requests there that can outlive the current account.
              prefetch={path === "/settings" ? false : null}
              aria-label={title}
              title={title}
              aria-current={url === path ? "page" : undefined}
            >
              <Icon size={20} />
              <span>{title}</span>
            </Link>
          ))}
        </nav>
        <div className="device">
          {account ? <Cloud size={18} /> : <Monitor size={18} />}
          <span>
            {demo
              ? "Data sementara"
              : account
                ? "Data akun"
                : "Penyimpanan lokal"}
          </span>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button
            className="rail-toggle"
            aria-label="Label navigasi"
            aria-expanded={!compact}
            onClick={() => setCompact(!compact)}
          >
            <PanelLeft size={19} />
          </button>
          <span className="mobile-brand">
            <span className="logo" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            Semigap
          </span>
          <span className="crumb">
            {display ? (
              <span className="identity">
                <span
                  className="initials"
                  data-color={
                    state.status === "ready"
                      ? state.data.settings.avatarColor
                      : undefined
                  }
                  aria-hidden
                >
                  {initials(display)}
                </span>
                <span>{display}</span>
              </span>
            ) : (
              routes.find((route) => route.path === path)?.title
            )}
          </span>
          <TimerIndicator />
          <button
            aria-label="Tentang statistik"
            className="demo"
            onClick={() => dialog.current?.showModal()}
          >
            <Info size={15} /> <span>Tentang statistik</span>
          </button>
        </header>
        <main id="content" tabIndex={-1}>
          {demo && (
            <section
              id="demo-notice"
              tabIndex={-1}
              className="demo-notice"
              aria-label="Mode demo"
            >
              <FlaskConical size={20} aria-hidden />
              <div>
                <strong>Mode demo</strong>
                <p>Data direset saat keluar atau muat ulang.</p>
              </div>
              <Link href="/" className="demo-link">
                <LogOut size={16} aria-hidden /> Keluar demo
              </Link>
            </section>
          )}
          {!demo && <NetworkNotice account={Boolean(account)} />}
          {warning && (
            <p role="alert" className="sync-warning">
              {warning}
            </p>
          )}
          <Reminders />
          {children}
        </main>
      </div>
      <dialog ref={dialog} aria-labelledby="demo-title">
        <form method="dialog">
          <button aria-label="Tutup">
            <X size={20} />
          </button>
          <h2 id="demo-title">Cara menghitung statistik</h2>
          <p>
            Target dan jumlah sesi mengikuti minggu berjalan. Grafik mencakup
            hari ini dan hari sebelumnya sesuai rentang pilihan. Streak dihitung
            dari hari berurutan dengan minimal satu menit belajar. Jika hari ini
            belum cukup satu menit, streak kemarin tetap berlaku sampai hari
            berganti.
          </p>
          <p>
            Kalender menandai setiap hari yang memiliki sesi. Warna makin terang
            pada 30 menit, 1 jam, dan 2 jam. Tren bulanan mencakup bulan
            berjalan sampai hari ini. Pilih kotak atau batang grafik dengan
            sentuhan atau tombol panah untuk melihat rinciannya.
          </p>
        </form>
      </dialog>
    </div>
  );
}
