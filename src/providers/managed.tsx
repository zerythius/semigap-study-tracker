"use client";
import { Materials } from "../features/settings/materials";
import {
  ClerkProvider,
  SignInButton,
  SignUpButton,
  SignOutButton,
  useAuth,
} from "@clerk/react";
import Link from "next/link";
import { ArrowRight, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { AccountBoundary, useAccount } from "./account";
import type { CloudRepository } from "../storage/cloud";

type Props = { children: (repo: CloudRepository | null) => ReactNode };
function Welcome() {
  return (
    <main className="welcome" aria-labelledby="welcome-title">
      <section>
        <div className="flex items-center gap-3 text-xl font-semibold tracking-tight">
          <span className="logo" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          Semigap
        </div>
        <h1 id="welcome-title">Lanjutkan belajarmu.</h1>
        <p>
          Masuk untuk melihat sesi, jadwal, dan progresmu di semua perangkat.
        </p>
        <SignInButton mode="modal">
          <button className="welcome-primary">
            Masuk <ArrowRight size={18} aria-hidden />
          </button>
        </SignInButton>
        <SignUpButton mode="modal">
          <button>Daftar akun baru</button>
        </SignUpButton>
        <Link href="/?demo=1">
          <FlaskConical size={16} aria-hidden /> Coba demo tanpa akun
        </Link>
      </section>
    </main>
  );
}

function Session({ children }: Props) {
  const { isLoaded, userId } = useAuth();
  if (!isLoaded) return <main>Memeriksa akun…</main>;
  if (!userId) return <Welcome />;
  return (
    <AccountBoundary
      key={userId}
      fallback={
        <SignOutButton>
          <button className="back">Keluar</button>
        </SignOutButton>
      }
    >
      {(repo) =>
        repo ? (
          children(repo)
        ) : (
          <main>
            <h1>Sesi perlu dimuat ulang</h1>
            <button className="back" onClick={() => location.reload()}>
              Muat ulang
            </button>
            <SignOutButton />
          </main>
        )
      }
    </AccountBoundary>
  );
}
export function ManagedBoundary({ children }: Props) {
  return (
    <ClerkProvider
      publishableKey={process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY!}
    >
      <Session>{children}</Session>
    </ClerkProvider>
  );
}
export function ManagedPanel() {
  const { account, warning, refresh } = useAccount();
  return (
    <>
      <section className="panel account-panel">
        <h2>Akun belajar</h2>
        {account && <p>Sinkronisasi aktif · @{account.username}</p>}
        <SignOutButton>
          <button className="back">Keluar</button>
        </SignOutButton>
        {warning && (
          <p role="alert">
            {warning}{" "}
            <button className="back" onClick={refresh}>
              Perbarui
            </button>
          </p>
        )}
      </section>
      {account && process.env.NEXT_PUBLIC_SEMIGAP_R2 === "enabled" && (
        <Materials key={account.id} profile={account.id} />
      )}
    </>
  );
}
