import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { AccountContext } from "../src/providers/account";
import { ManagedPanel, localization } from "../src/providers/managed";

vi.mock("@clerk/react", () => ({
  SignOutButton: ({ children }: { children: React.ReactNode }) => children,
  useClerk: () => ({}),
}));

function render(active: boolean) {
  const account = active
    ? { id: crypto.randomUUID(), username: "pelajar_test" }
    : undefined;
  return renderToStaticMarkup(
    createElement(
      AccountContext.Provider,
      { value: { account, enabled: true, empty: false, warning: "" } },
      createElement(ManagedPanel),
    ),
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

it("shows the exact phrase Clerk accepts for account deletion", () => {
  const phrase = localization.formFieldInputPlaceholder__confirmDeletionUserAccount;
  const { start, deletePage } = localization.userProfile;
  expect(phrase).toBe("Hapus akun");
  expect(deletePage.actionDescription).toContain(`"${phrase}"`);
  expect(deletePage.confirm).toBe(phrase);
  expect(start.dangerSection.deleteAccountButton).toBe(phrase);
});

it.each(["enabled", "worker"])("explains permanent deletion before opening Clerk in %s mode", (mode) => {
  vi.stubEnv("NEXT_PUBLIC_ACCOUNT_LIFECYCLE", mode);
  const html = render(true);
  expect(html).toContain("Kelola atau hapus akun");
  expect(html).toContain("dihapus permanen");
  expect(html).toContain("Buka pengaturan akun");
  expect(render(false)).not.toContain("Buka pengaturan akun");
});

it("keeps sign-out available when account deletion is disabled", () => {
  vi.stubEnv("NEXT_PUBLIC_ACCOUNT_LIFECYCLE", undefined);
  const html = render(true);
  expect(html).toContain("Keluar");
  expect(html).not.toContain("Kelola atau hapus akun");
});
