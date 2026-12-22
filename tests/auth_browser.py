"""Check the managed entry when the identity provider cannot load. Loopback only."""
import os

from playwright.sync_api import expect, sync_playwright

from browser import audit

origin = "http://localhost:3447"


def check(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 844})
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.route("**/*.clerk.accounts.dev/**", lambda route: route.abort())
    path = origin + "/sessions?auth=signup"
    page.goto(path + "#/verify-email-address", wait_until="domcontentloaded")
    expect(page.get_by_role("heading", name="Layanan akun belum bisa dimuat")).to_be_visible(timeout=45000)
    expect(page.locator(".shell")).to_have_count(0)
    page.locator(".verify-help summary").press("Enter")
    expect(page.get_by_text("Mulai ulang verifikasi")).to_be_visible()
    audit(page)
    with page.expect_navigation(wait_until="domcontentloaded"):
        page.get_by_text("Mulai ulang verifikasi").click()
    assert page.url == path
    assert origin + "/api/cloud" not in requests
    page.close()
    print(width, "managed entry recovery passed", flush=True)


if __name__ == "__main__":
    with sync_playwright() as driver:
        engine = driver.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
        for size in (1280, 390, 320):
            check(engine, size)
        engine.close()
