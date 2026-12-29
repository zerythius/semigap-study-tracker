"use client";
import {
  ClerkProvider,
  ClerkFailed,
  ClerkLoaded,
  ClerkLoading,
  SignOutButton,
  useAuth,
  useClerk,
} from "@clerk/react";
import { idID } from "@clerk/localizations/id-ID";
import { AuthScreen } from "./auth-screen";
import type { ReactNode } from "react";
import { AccountBoundary, useAccount } from "./account";
import type { CloudRepository } from "../storage/cloud";

// Clerk validates the typed phrase against its localized placeholder.
const deletionPhrase = "Hapus akun";
export const localization = {
  ...idID,
  formFieldInputPlaceholder__confirmDeletionUserAccount: deletionPhrase,
  userProfile: {
    ...idID.userProfile,
    start: {
      ...idID.userProfile?.start,
      headerTitle__account: "Detail profil",
      headerTitle__security: "Keamanan",
      activeDevicesSection: {
        ...idID.userProfile?.start?.activeDevicesSection,
        title: "Perangkat aktif",
      },
      dangerSection: {
        ...idID.userProfile?.start?.dangerSection,
        title: "Penghapusan akun",
        deleteAccountButton: deletionPhrase,
      },
    },
    deletePage: {
      ...idID.userProfile?.deletePage,
      actionDescription: `Ketik "${deletionPhrase}" di bawah untuk melanjutkan.`,
      confirm: deletionPhrase,
    },
  },
  formFieldInputPlaceholder__emailAddress_username: "Email atau nama pengguna",
  formFieldInputPlaceholder__emailAddress: "nama@contoh.com",
  formFieldInputPlaceholder__username: "Pilih nama pengguna",
  formFieldInputPlaceholder__password: "Masukkan kata sandi",
  formFieldInputPlaceholder__signUpPassword: "Buat kata sandi",
};

type Props = { children: (repo: CloudRepository | null) => ReactNode };
function Session({ children }: Props) {
  const { isLoaded, userId } = useAuth();
  if (!isLoaded) return <main>Memeriksa akun…</main>;
  if (!userId) return <AuthScreen />;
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
      localization={localization}
      appearance={{
        variables: {
          colorBackground: "#15191f",
          colorForeground: "#f4f4f5",
          colorMutedForeground: "#bbc3ce",
          colorPrimary: "#bcf578",
          colorPrimaryForeground: "#11170b",
          colorInput: "#0e1116",
          colorInputForeground: "#f4f4f5",
          colorDanger: "#ff9f9f",
          colorNeutral: "#ffffff",
          borderRadius: "0.8rem",
          fontFamily: "inherit",
        },
        elements: {
          rootBox: "sg-clerk-root",
          cardBox: "sg-clerk-box",
          card: "sg-clerk-card",
          formFieldInput: "sg-clerk-input",
        },
      }}
      publishableKey={process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY!}
    >
      <ClerkLoading>
        <main role="status">Memeriksa akun…</main>
      </ClerkLoading>
      <ClerkFailed>
        <AuthScreen unavailable />
      </ClerkFailed>
      <ClerkLoaded>
        <Session>{children}</Session>
      </ClerkLoaded>
    </ClerkProvider>
  );
}
export function ManagedPanel() {
  const clerk = useClerk();
  const { account, warning, refresh } = useAccount();
  return (
    <>
      <section className="panel account-panel">
        <h2>Akun belajar</h2>
        {account && <p>Sinkronisasi aktif · @{account.username}</p>}
        <SignOutButton>
          <button className="back">Keluar</button>
        </SignOutButton>
        {account &&
          (process.env.NEXT_PUBLIC_ACCOUNT_LIFECYCLE === "enabled" ||
            process.env.NEXT_PUBLIC_ACCOUNT_LIFECYCLE === "worker") && (
            <details>
              <summary className="cursor-pointer py-3">
                Kelola atau hapus akun
              </summary>
              <p>
                Ekspor data dan unduh materi terlebih dahulu. Setelah
                penghapusan dikonfirmasi di Clerk, profil, cadangan, dan materi
                akan dihapus permanen. Pembersihan berkas berjalan bertahap.
              </p>
              <button className="back" onClick={() => clerk.openUserProfile()}>
                Buka pengaturan akun
              </button>
            </details>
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
    </>
  );
}
