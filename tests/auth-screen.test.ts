import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuthScreen } from "../src/providers/auth-screen";

const query = vi.hoisted(() => new URLSearchParams());
vi.mock("next/navigation", () => ({
  usePathname: () => "/sessions",
  useSearchParams: () => query,
}));
vi.mock("@clerk/react", () => ({
  SignIn: ({ signUpUrl }: { signUpUrl: string }) =>
    createElement("a", { href: signUpUrl }, "Daftar"),
  SignUp: ({ signInUrl }: { signInUrl: string }) =>
    createElement("a", { href: signInUrl }, "Masuk"),
}));

describe("managed authentication", () => {
  it("keeps the original path and drops untrusted redirect parameters", () => {
    query.set("redirect_url", "https://untrusted.invalid");
    query.set("auth", "unknown");
    const login = renderToStaticMarkup(createElement(AuthScreen));
    expect(login).toContain('href="/sessions?auth=signup"');
    expect(login).not.toContain("untrusted.invalid");
    query.set("auth", "signup");
    const signup = renderToStaticMarkup(createElement(AuthScreen));
    expect(signup).toContain('href="/sessions"');
    expect(signup).toContain("Mulai ulang verifikasi");
    expect(signup).toContain('href="/?demo=1"');
  });

  it("offers recovery without displaying a private dashboard on load failure", () => {
    const error = renderToStaticMarkup(createElement(AuthScreen, { unavailable: true }));
    expect(error).toContain('role="alert"');
    expect(error).toContain("Mulai ulang verifikasi");
    expect(error).not.toContain('href="/sessions');
  });
});
