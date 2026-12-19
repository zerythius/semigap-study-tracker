"""Two isolated browser profiles against a disposable local database only."""
import os
import sys
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from browser import audit

origin = "http://127.0.0.1:3388"
settings = origin + "/settings"
key = "semigap:study-data"
engine_name = sys.argv[1] if len(sys.argv)>1 else "chromium"
username = "study_" + engine_name


def button(scope, label):
    return scope.get_by_role("button", name=label, exact=True)


def sign_in(page, label, password="local test account"):
    button(page, label).click()
    dialog = page.get_by_role("dialog")
    dialog.get_by_label("Nama pengguna").fill(username)
    dialog.get_by_label("Kata sandi").fill(password)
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
    mobile.goto(settings, wait_until="domcontentloaded")
    prompt = mobile.get_by_role("dialog")
    button(mobile, "Buat kode pemulihan").click()
    prompt.get_by_label("Kata sandi").fill("local test account")
    audit(mobile)
    button(prompt, "Buat kode pemulihan").click()
    code = prompt.locator("code").inner_text()
    assert len(code) == 39
    audit(mobile)
    button(prompt, "Selesai").click()
    expect(mobile.locator("code.recovery-value")).to_have_count(0)
    button(desktop, "Lupa kata sandi?").click()
    dialog.get_by_label("Nama pengguna").fill(username)
    dialog.get_by_label("Kode pemulihan").fill(code)
    new_password = "changed fixture password"
    dialog.get_by_label("Kata sandi baru").fill(new_password)
    audit(desktop)
    button(dialog, "Atur ulang kata sandi").click()
    expect(desktop.get_by_text("Kata sandi diperbarui.", exact=False)).to_be_visible()
    button(mobile, "Perbarui").click()
    expect(button(mobile, "Masuk")).to_be_visible()
    sign_in(desktop, "Masuk", new_password)
    expect(desktop.locator(".goal-info")).to_contain_text("16 jam")
    button(desktop, "Hapus akun").click()
    dialog.get_by_label("Ketik nama pengguna tanpa @").fill(username)
    dialog.get_by_label("Kata sandi").fill(new_password)
    audit(desktop)
    button(dialog, "Hapus akun").click()
    expect(button(desktop, "Masuk")).to_be_visible()
    assert desktop.evaluate("k => localStorage.getItem(k)", key) == local
    desktop.route("**/api/cloud", lambda route: route.abort())
    desktop.reload()
    button(desktop, "Gunakan data lokal tanpa sinkronisasi").click()
    expect(desktop.locator(".goal-info strong")).to_have_text("25 mnt")
    assert not errors, errors
    print(engine_name, "account, copy, conflicts, demo, logout, recovery, deletion and local fallback passed")


if __name__ == "__main__":
    with sync_playwright() as driver:
        engine = getattr(driver, engine_name).launch(executable_path=os.getenv("CHROME_PATH") if engine_name=="chromium" else None)
        check(engine)
        engine.close()
