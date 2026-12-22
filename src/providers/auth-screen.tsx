"use client";

import { SignIn, SignUp } from "@clerk/react";
import { ArrowUpRight, ChevronDown, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import "./auth-screen.css";

function VerificationHelp() {
  return (
    <details className="verify-help">
      <summary>
        <ShieldCheck size={17} aria-hidden />
        Verifikasi belum selesai?
        <ChevronDown size={16} aria-hidden />
      </summary>
      <p>
        Jika kotak verifikasi tidak muncul, buka halaman ini di Chrome, Safari,
        atau Firefox terbaru. Pastikan JavaScript aktif dan pemblokir konten
        tidak memblokir challenges.cloudflare.com.
      </p>
      <p>
        Jika verifikasi kedaluwarsa, mulai ulang formulir. Isian akan dihapus.
      </p>
      <button
        type="button"
        onClick={() => {
          const url = new URL(window.location.href);
          url.hash = "";
          // A hash-only navigation does not remount the verification flow.
          window.history.replaceState(window.history.state, "", url);
          window.location.reload();
        }}
      >
        Mulai ulang verifikasi
      </button>
    </details>
  );
}

export function AuthScreen({ unavailable = false }: { unavailable?: boolean }) {
  const signup = useSearchParams().get("auth") === "signup";
  const path = usePathname();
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
        <div aria-hidden="true" className="auth-graph">
          {[24, 40, 32, 61, 47, 73, 95].map((height, i) => (
            <span key={i} style={{ height: height + "%" }} />
          ))}
        </div>
        <Link href="/?demo=1">
          Coba demo tanpa akun <ArrowUpRight size={17} aria-hidden />
        </Link>
      </div>
      <div className="auth-form">
        {unavailable ? (
          <div role="alert">
            <h1>Layanan akun belum bisa dimuat</h1>
            <p>Periksa koneksi internet, lalu muat ulang halaman.</p>
          </div>
        ) : signup ? (
          <SignUp routing="hash" signInUrl={path} fallbackRedirectUrl={path} />
        ) : (
          <SignIn
            routing="hash"
            signUpUrl={path + "?auth=signup"}
            fallbackRedirectUrl={path}
          />
        )}
        <VerificationHelp />
      </div>
    </main>
  );
}
