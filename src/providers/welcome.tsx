import { InstallControl } from "@/features/pwa/provider";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { AccountPanel } from "../features/settings/account-panel";
import "../app/settings/settings.css";
import "./welcome.css";

export function Welcome({ openLocal }: { openLocal?: () => void }) {
  return (
    <main className="auth-screen">
      <div className="auth-story">
        <div className="auth-wordmark">
          <span className="logo" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          Semigap
        </div>
        <div className="auth-copy">
          <div className="auth-headline">
            Belajar sedikit.
            <br />
            <span>Rutin tiap hari.</span>
          </div>
          <p>
            Atur jadwal, catat sesi fokus, dan pantau progres belajarmu di semua
            perangkat.
          </p>
        </div>
        <div aria-hidden="true" className="auth-landscape" />
        <Link href="/?demo=1" prefetch={false}>
          Coba demo tanpa akun <ArrowUpRight size={17} aria-hidden />
        </Link>
      </div>

      <div className="settings entry">
        <AccountPanel entry />
        <InstallControl compact />
        {openLocal && (
          <button className="entry-local" onClick={openLocal}>
            Buka data lokal di perangkat ini
          </button>
        )}
      </div>
    </main>
  );
}
