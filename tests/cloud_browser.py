"""Two isolated browser profiles against a disposable local database only."""
import os
import sys
import re
import time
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


def sign_in(page, label, password="Test!234"):
    if label == "Buat akun":
        button(page, "Daftar").click()
    entry = page.locator(".entry-card")
    entry.get_by_label("Nama pengguna").fill(username)
    field = entry.get_by_label("Kata sandi", exact=True)
    expect(field).to_have_attribute("minlength", "8")
    expect(field).to_have_attribute("maxlength", "128")
    field.fill(password)
    if label == "Buat akun":
        button(entry, "Tampilkan kata sandi").click()
        expect(field).to_have_attribute("type", "text")
        button(entry, "Sembunyikan kata sandi").click()
        expect(field).to_have_attribute("type", "password")
        entry.get_by_label("Ulangi kata sandi", exact=True).fill(password)
    audit(page)
    button(entry, "Masuk ke dashboard" if label == "Masuk" else label).click()
    if label == "Buat akun":
        expect(page.locator(".setup-code")).to_be_visible()
        audit(page)
        button(page, "Kode sudah disimpan").click()
        expect(page.locator(".setup-code")).to_have_count(0)
        button(page, "Lewati").click()
    expect(page.get_by_text("@" + username, exact=True)).to_be_visible()


def capture(page, name):
    if directory := os.getenv("PREVIEW_DIR"):
        page.evaluate("document.fonts.ready")
        page.screenshot(path=Path(directory) / f"Semigap-v2.2-{name}.png",
                        animations="disabled")


def inbox(page, address, subject):
    for _ in range(60):
        mail = page.request.get(f"http://127.0.0.1:3399/inbox/{address}").json()
        if mail:
            assert mail["to"] == [address] and subject in mail["subject"]
            return re.search(r"[0-9a-f]{4}(?:-[0-9a-f]{4}){2}", mail["text"]).group()
        time.sleep(0.1)
    raise AssertionError("No message in the simulated inbox")


def check_email(desktop, mobile, password):
    address = username + "@example.test"
    dialog = desktop.get_by_role("dialog")
    button(desktop, "Verifikasi email").click()
    dialog.get_by_label("Alamat email").fill(address)
    dialog.get_by_label("Kata sandi saat ini", exact=True).fill(password)
    audit(desktop)
    button(dialog, "Kirim kode").click()
    dialog.get_by_label("Kode email").fill(inbox(desktop, address, "Verifikasi"))
    button(dialog, "Verifikasi").click()
    expect(desktop.get_by_text(address, exact=True)).to_be_visible()
    desktop.reload()
    expect(desktop.get_by_text(address, exact=True)).to_be_visible()
    prompt = mobile.get_by_role("dialog")
    button(mobile, "Pulihkan lewat email").click()
    prompt.get_by_label("Nama pengguna").fill(username)
    prompt.get_by_label("Alamat email").fill(address)
    button(prompt, "Kirim kode").click()
    prompt.get_by_label("Kode email").fill(inbox(mobile, address, "Atur ulang"))
    password = "Mail!234"
    prompt.get_by_label("Kata sandi baru", exact=True).fill(password)
    audit(mobile)
    button(prompt, "Simpan kata sandi").click()
    expect(mobile.get_by_text("Kata sandi diperbarui.", exact=False)).to_be_visible()
    button(desktop, "Perbarui").click()
    expect(button(desktop, "Masuk")).to_be_visible()
    sign_in(desktop, "Masuk", password)
    expect(desktop.locator(".goal-info")).to_contain_text("16 jam")
    button(desktop, "Lepas email").click()
    dialog.get_by_label("Kata sandi saat ini", exact=True).fill(password)
    button(dialog, "Lepas email").click()
    expect(button(desktop, "Verifikasi email")).to_be_visible()
    print(engine_name, "simulated mail verification, recovery and removal passed", flush=True)
    return password


def setup_profile(browser):
    expect.set_options(timeout=20000)
    page = browser.new_page(viewport={"width": 320, "height": 760})
    page.goto(settings)
    button(page, "Daftar").click()
    user = page.get_by_label("Nama pengguna")
    user.fill("x!")
    expect(user).to_have_attribute("aria-invalid", "true")
    user.fill("new_" + engine_name)
    expect(user).to_have_attribute("aria-invalid", "false")
    page.get_by_label("Kata sandi", exact=True).fill("Test!234")
    repeat = page.get_by_label("Ulangi kata sandi", exact=True)
    repeat.fill("Test!235")
    button(page, "Buat akun").click()
    expect(page.locator(".entry-card").get_by_role("alert")).to_contain_text("belum sama")
    repeat.fill("Test!234")
    expect(page.locator(".entry-card").get_by_role("alert")).to_have_count(0)
    button(page, "Buat akun").click()
    button(page, "Kode sudah disimpan").click()
    page.get_by_label("Nama panggilan").fill("Rani Putri")
    page.get_by_label("Target mingguan (jam)").fill("14")
    page.get_by_label("Tanggal UTBK 2027").select_option("2027-04-24")
    audit(page)
    button(page, "Simpan rencana").click()
    expect(page.locator(".profile-name strong")).to_have_text("Rani Putri")
    expect(page.locator(".profile-name .initials")).to_have_text("RP")
    expect(page.locator(".goal-info")).to_contain_text("14 jam")
    button(page, "Ubah profil").click()
    page.get_by_role("radio", name="Ungu").check()
    audit(page)
    page.get_by_label("Nama panggilan").fill("Rani Dewi")
    button(page, "Simpan profil").click()
    expect(page.locator(".profile-name strong")).to_have_text("Rani Dewi")
    page.reload()
    expect(page.locator(".profile-name .initials")).to_have_attribute("data-color", "Ungu")
    page.locator('nav a[href="/"]').click()
    expect(page.locator(".exam-date")).to_contain_text("24 April 2027")
    expect(page.locator(".salutation h1")).to_contain_text(", Rani")
    focus = page.get_by_role("link", name="Mulai fokus", exact=True)
    expect(focus).to_have_attribute("href", "/focus")
    expect(focus).to_have_accessible_description(re.compile(r"Hari ini · .+ lagi"))
    audit(page)
    page.goto(origin + "/?demo=1")
    expect(page.locator(".salutation h1")).to_be_visible()
    expect(page.locator(".salutation h1")).not_to_contain_text("Rani")
    page.context.close()
    print(engine_name, "personalized onboarding passed", flush=True)


def check(browser):
    # Account changes trigger a full reload followed by a separate session read.
    expect.set_options(timeout=20000)
    # Keep the API-only failure simulation under Playwright routing control.
    # The separate PWA test disconnects the network with the real worker active.
    desktop = browser.new_page(
        viewport={"width": 1440, "height": 1000}, service_workers="block"
    )
    health = desktop.request.get(origin + "/api/health")
    assert health.status == 200 and health.json() == {"status": "ok"}
    assert health.headers["cache-control"] == "no-store"
    mobile = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    for page in (desktop, mobile):
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(20000)

    # Register interception before any navigation. Enabling request interception
    # mid-page can interrupt outstanding WebKit route prefetches.
    offline = False
    desktop.route("**/api/cloud", lambda route: route.abort() if offline else route.continue_())
    desktop.goto(origin, wait_until="domcontentloaded")
    expect(desktop.get_by_role("heading", name="Masuk ke Semigap")).to_be_visible()
    expect(desktop.locator("nav")).to_have_count(0)
    audit(desktop)
    desktop.get_by_role("link", name="Coba demo tanpa akun").click()
    expect(desktop.get_by_role("region", name="Mode demo")).to_be_visible()
    # The demo banner renders before its study data is ready.
    expect(desktop.locator("main h1")).to_be_visible()
    audit(desktop)
    desktop.get_by_role("link", name="Keluar demo").click()
    expect(button(desktop, "Masuk ke dashboard")).to_be_visible()
    audit(desktop)
    # Create an existing, device-only log before signing up.
    offline = True
    desktop.reload()
    button(desktop, "Gunakan data lokal tanpa sinkronisasi").click()
    offline = False
    button(desktop, "Tambah sesi").click()
    desktop.locator('input[name="subject"]').fill("Kalkulus")
    button(desktop, "Simpan sesi").click()
    expect(desktop.locator(".total strong")).to_have_text("25 mnt")
    button(desktop, "Atur tanggal UTBK").click()
    desktop.locator('[name="exam"]').select_option("2027-04-25")
    button(desktop, "Simpan").click()
    expect(desktop.locator(".exam-date")).to_contain_text("25 April 2027")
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
    expect(button(mobile, "Masuk ke dashboard")).to_be_visible()
    mobile.set_viewport_size({"width": 320, "height": 750})
    audit(mobile)
    mobile.set_viewport_size({"width": 390, "height": 844})
    sign_in(mobile, "Masuk")
    expect(mobile.locator(".goal-info strong")).to_have_text("25 mnt")
    audit(mobile)
    capture(mobile, "Mobile")
    # Use the app links so WebKit can finish route prefetches during navigation.
    mobile.locator('nav a[href="/"]').click()
    expect(mobile.locator(".exam-date")).to_contain_text("25 April 2027")
    mobile.locator('nav a[href="/settings"]').click()
    expect(mobile.locator(".goal-info strong")).to_have_text("25 mnt")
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
    expect(mobile.get_by_role("region", name="Mode demo")).to_be_visible()
    expect(mobile.locator(".account-panel")).to_have_count(0)
    assert origin + "/api/cloud" not in calls
    button(desktop, "Keluar").click()
    button(dialog, "Keluar").click()
    expect(button(desktop, "Masuk ke dashboard")).to_be_visible()
    expect(desktop.locator(".goal-info")).to_have_count(0)
    button(desktop, "Buka data lokal di perangkat ini").click()
    expect(desktop.locator(".goal-info strong")).to_have_text("25 mnt")
    audit(desktop)
    desktop.reload()
    expect(button(desktop, "Masuk ke dashboard")).to_be_visible()
    assert desktop.evaluate("k => localStorage.getItem(k)", key) == local
    mobile.goto(settings, wait_until="domcontentloaded")
    prompt = mobile.get_by_role("dialog")
    button(mobile, "Buat kode pemulihan").click()
    prompt.get_by_label("Kata sandi", exact=True).fill("Test!234")
    audit(mobile)
    button(prompt, "Buat kode pemulihan").click()
    code = prompt.locator("code").inner_text()
    assert len(code) == 39
    audit(mobile)
    button(prompt, "Selesai").click()
    expect(mobile.locator("code.recovery-value")).to_have_count(0)
    button(desktop, "Lupa kata sandi?").click()
    desktop.get_by_label("Nama pengguna").fill(username)
    desktop.get_by_label("Kode pemulihan").fill(code)
    new_password = "Next!234"
    desktop.get_by_label("Kata sandi baru", exact=True).fill(new_password)
    audit(desktop)
    button(desktop, "Atur ulang kata sandi").click()
    expect(desktop.get_by_text("Kata sandi diperbarui.", exact=False)).to_be_visible()
    button(mobile, "Perbarui").click()
    expect(button(mobile, "Masuk")).to_be_visible()
    sign_in(desktop, "Masuk", new_password)
    expect(desktop.locator(".goal-info")).to_contain_text("16 jam")
    if os.getenv("SEMIGAP_TEST_MAIL") == "1":
        new_password = check_email(desktop, mobile, new_password)
    else:
        expect(button(desktop, "Verifikasi email")).to_have_count(0)
    button(desktop, "Hapus akun").click()
    dialog.get_by_label("Ketik nama pengguna tanpa @").fill(username)
    dialog.get_by_label("Kata sandi", exact=True).fill(new_password)
    audit(desktop)
    button(dialog, "Hapus akun").click()
    expect(button(desktop, "Masuk")).to_be_visible()
    assert desktop.evaluate("k => localStorage.getItem(k)", key) == local
    offline = True
    desktop.reload()
    button(desktop, "Gunakan data lokal tanpa sinkronisasi").click()
    expect(desktop.locator(".goal-info strong")).to_have_text("25 mnt")
    assert not errors, errors
    print(engine_name, "account, copy, conflicts, demo, logout, recovery, deletion and local fallback passed")


if __name__ == "__main__":
    with sync_playwright() as driver:
        engine = getattr(driver, engine_name).launch(executable_path=os.getenv("CHROME_PATH") if engine_name=="chromium" else None)
        setup_profile(engine)
        check(engine)
        engine.close()
