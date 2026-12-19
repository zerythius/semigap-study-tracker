"""Two isolated browser profiles against a disposable local database only."""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from browser import audit

origin = "http://127.0.0.1:3388"
settings = origin + "/settings"
key = "semigap:study-data"
username = "study_pilot"


def button(scope, label):
    return scope.get_by_role("button", name=label, exact=True)


def sign_in(page, label):
    button(page, label).click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_label("Nama pengguna").fill(username)
    dialog.get_by_label("Kata sandi").fill("local test account")
    audit(page)
    button(dialog, label).click()
    expect(page.get_by_text("@" + username, exact=True)).to_be_visible()


def capture(page, name):
    if directory := os.getenv("PREVIEW_DIR"):
        page.evaluate("document.fonts.ready")
        page.screenshot(path=Path(directory) / f"Semigap-v2.2-{name}.png",
                        animations="disabled")


def check(browser):
    desktop = browser.new_page(viewport={"width": 1440, "height": 1000})
    mobile = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    for page in (desktop, mobile):
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(20000)

    desktop.goto(origin, wait_until="domcontentloaded")
    button(desktop, "Tambah sesi").click()
    desktop.locator('input[name="subject"]').fill("Kalkulus")
    button(desktop, "Simpan sesi").click()
    expect(desktop.locator(".total strong")).to_have_text("25 mnt")
    local = desktop.evaluate("k => localStorage.getItem(k)", key)
    desktop.goto(settings, wait_until="domcontentloaded")
    sign_in(desktop, "Buat akun")
    expect(desktop.locator(".goal-info strong")).to_have_text("0 jam")
    audit(desktop)
    capture(desktop, "Desktop")
    button(desktop, "Salin data lokal").click()
    dialog = desktop.get_by_role("dialog")
    expect(dialog).to_contain_text("1 sesi")
    button(dialog, "Batal").click()
    expect(desktop.locator(".goal-info strong")).to_have_text("0 jam")
    button(desktop, "Salin data lokal").click()
    button(dialog, "Salin ke akun").click()
    expect(desktop.locator(".goal-info strong")).to_have_text("25 mnt")
    expect(button(desktop, "Salin data lokal")).to_have_count(0)
    mobile.goto(settings, wait_until="domcontentloaded")
    sign_in(mobile, "Masuk")
    expect(mobile.locator(".goal-info strong")).to_have_text("25 mnt")
    audit(mobile)
    capture(mobile, "Mobile")
    mobile.set_viewport_size({"width": 320, "height": 750})
    audit(mobile)
    mobile.locator('[name="hours"]').fill("18")
    button(mobile, "Simpan target").click()
    expect(mobile.locator(".goal-info")).to_contain_text("18 jam")
    desktop.locator('[name="hours"]').fill("21")
    button(desktop, "Simpan target").click()
    expect(desktop.locator(".sync-warning")).to_contain_text("Data berubah")
    expect(desktop.locator(".goal-info")).to_contain_text("18 jam")
    mobile.locator('[name="hours"]').fill("16")
    button(mobile, "Simpan target").click()
    expect(mobile.locator(".goal-info")).to_contain_text("16 jam")
    button(desktop, "Perbarui").click()
    expect(desktop.locator(".goal-info")).to_contain_text("16 jam")
    assert mobile.evaluate("k => localStorage.getItem(k)", key) is None
    assert desktop.evaluate("k => localStorage.getItem(k)", key) == local
    calls = []
    mobile.on("request", lambda r: calls.append(r.url))
    mobile.goto(settings + "?demo=1", wait_until="domcontentloaded")
    expect(mobile.locator(".account-panel")).to_have_count(0)
    assert origin + "/api/cloud" not in calls
    button(desktop, "Keluar").click()
    button(dialog, "Keluar").click()
    expect(button(desktop, "Masuk")).to_be_visible()
    expect(desktop.locator(".goal-info strong")).to_have_text("25 mnt")
    assert desktop.evaluate("k => localStorage.getItem(k)", key) == local
    desktop.route("**/api/cloud", lambda route: route.abort())
    desktop.reload()
    button(desktop, "Gunakan data lokal tanpa sinkronisasi").click()
    expect(desktop.locator(".goal-info strong")).to_have_text("25 mnt")
    assert not errors, errors
    print("Account, migration, conflict, demo, logout and offline fallback passed")


if __name__ == "__main__":
    with sync_playwright() as driver:
        engine = driver.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
        check(engine)
        engine.close()
