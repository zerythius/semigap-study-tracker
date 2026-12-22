"use client";
import { Materials } from "../features/settings/materials";
import {
  ClerkProvider,
  SignInButton,
  SignOutButton,
  useAuth,
} from "@clerk/react";
import type { ReactNode } from "react";
import { AccountBoundary, useAccount } from "./account";
import type { CloudRepository } from "../storage/cloud";

type Props = { children: (repo: CloudRepository | null) => ReactNode };
function Session({ children }: Props) {
  const { isLoaded, userId } = useAuth();
  if (!isLoaded) return <main>Memeriksa akun…</main>;
  if (!userId) return <div key="local">{children(null)}</div>;
  return (
    <AccountBoundary key={userId}>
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
        {account ? (
          <>
            <p>Sinkronisasi aktif · @{account.username}</p>
            <SignOutButton>
              <button className="back">Keluar</button>
            </SignOutButton>
          </>
        ) : (
          <>
            <p>Data lokal tetap di perangkat. Masuk untuk membuka data akun.</p>
            <SignInButton mode="modal">
              <button className="session-primary">Masuk atau daftar</button>
            </SignInButton>
          </>
        )}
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
