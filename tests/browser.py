"""Production smoke checks. Run from the project root with a local Next server."""
import argparse
import os
from datetime import datetime, timezone

from playwright.sync_api import expect, sync_playwright


def audit(page):
    if not page.evaluate("typeof axe !== 'undefined'"):
        page.add_script_tag(path="node_modules/axe-core/axe.min.js")
    failures = page.evaluate("""async () => (await axe.run()).violations.map(
        v => [v.id, v.nodes.map(n => n.target)])""")
    assert not failures, (page.url, failures)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def check(browser, origin, width):
    ctx = browser.new_context(
        viewport={"width": width, "height": 850},
        reduced_motion="reduce" if width == 320 else "no-preference",
    )
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.clock.set_fixed_time(datetime(2026, 12, 18, 4, tzinfo=timezone.utc))
    page.goto(origin + "/", wait_until="domcontentloaded")

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def navigate(path):
        page.locator(f'nav a[href="{path}"]').click()
        page.wait_for_url(origin + path)
        expect(page.locator("main h1")).to_be_visible()

    expect(page.get_by_text("Belum ada sesi belajar")).to_be_visible()
    audit(page)
    page.get_by_role("link", name="Coba demo interaktif").press("Enter")
    expect(page.locator("#demo-notice")).to_be_focused()
    expect(page.locator(".activity svg").first).to_be_visible()
    expect(page.get_by_role("region", name="Mode demo")).to_be_visible()
    button("30 hari").click()
    expect(page.locator("table caption")).to_contain_text("30 hari")
    page.locator(".distribution button").first.click()
    expect(page.locator(".center-label")).to_contain_text("%")
    audit(page)
    page.get_by_role("link", name="Keluar demo").press("Enter")
    expect(page.locator("main")).to_be_focused()
    expect(page.get_by_text("Belum ada sesi belajar")).to_be_visible()
    assert page.evaluate("localStorage.getItem('semigap:study-data')") is None
    add = button("Tambah sesi")
    add.focus()
    page.keyboard.press("Enter")
    topic = page.locator('input[name="subject"]')
    expect(topic).to_be_focused()
    page.locator("dialog[open]").evaluate(
        "d => Promise.all(d.getAnimations().map(a => a.finished))"
    )
    audit(page)
    page.keyboard.press("Escape")
    expect(add).to_be_focused()
    expect(page.locator(".editor")).to_have_count(0)
    add.click()
    topic.fill("Kalkulus")
    button("Simpan sesi").click()
    expect(page.locator(".activity svg").first).to_be_visible()
    expect(page.locator(".total strong")).to_have_text("25 mnt")
    expect(page.get_by_role("table")).to_have_count(1)
    audit(page)
    navigate("/sessions")
    audit(page)
    button("Hapus Kalkulus").focus()
    page.keyboard.press("Enter")
    expect(button("Urungkan")).to_be_focused()
    page.keyboard.press("Enter")
    expect(button("Edit Kalkulus")).to_be_visible()
    navigate("/focus")
    audit(page)
    button("Stopwatch").click()
    button("Mulai fokus").click()
    expect(page.locator(".live-timer")).to_be_visible()
    page.clock.set_fixed_time(datetime(2026, 12, 18, 4, 2, tzinfo=timezone.utc))
    expect(page.locator('[role="timer"]')).to_have_text("02:00")
    button("Jeda").click()
    expect(button("Lanjutkan")).to_be_visible()
    page.reload(wait_until="domcontentloaded")
    button("Selesai").click()
    expect(page.locator(".live-timer")).to_have_count(0)
    navigate("/settings")
    audit(page)
    page.locator('[name="hours"]').fill("14")
    button("Simpan target").click()
    expect(page.locator(".goal-info")).to_contain_text("14 jam")
    navigate("/")
    expect(page.locator(".total strong")).to_have_text("27 mnt")
    # A direct demo link must not expose or alter an existing profile.
    personal = page.evaluate("localStorage.getItem('semigap:study-data')")
    assert personal
    page.goto(origin + "/?demo=1", wait_until="domcontentloaded")
    original = page.locator(".total strong").inner_text()
    button("Tambah sesi").click()
    topic.fill("Demo saja")
    button("Simpan sesi").click()
    expect(page.locator(".total strong")).not_to_have_text(original)
    navigate("/schedule?demo=1")
    expect(page.locator(".plan").first).to_be_visible()
    expect(page.get_by_role("button", name="Google Calendar")).to_have_count(0)
    navigate("/settings?demo=1")
    expect(page.locator("input[type=file]")).to_have_count(0)
    page.locator('[name="hours"]').fill("20")
    button("Simpan target").click()
    expect(page.locator(".goal-info")).to_contain_text("20 jam")
    navigate("/focus?demo=1")
    button("Mulai fokus").click()
    expect(page.locator(".live-timer")).to_have_attribute("href", "/focus?demo=1")
    navigate("/?demo=1")
    expect(page.locator(".total")).to_contain_text("20 jam")
    expect(page.locator(".live-timer")).to_be_visible()
    page.get_by_role("link", name="Keluar demo").click()
    expect(page.locator(".total strong")).to_have_text("27 mnt")
    expect(page.locator(".live-timer")).to_have_count(0)
    assert page.evaluate("localStorage.getItem('semigap:study-data')") == personal
    page.goto(origin + "/?demo=1", wait_until="domcontentloaded")
    button("Tambah sesi").click()
    topic.fill("Demo sementara")
    button("Simpan sesi").click()
    expect(page.locator(".total strong")).not_to_have_text(original)
    page.reload(wait_until="domcontentloaded")
    expect(page.locator(".total strong")).to_have_text(original)
    expect(page.locator(".live-timer")).to_have_count(0)
    page.get_by_role("link", name="Keluar demo").click()
    expect(page.locator(".total strong")).to_have_text("27 mnt")
    assert page.evaluate("localStorage.getItem('semigap:study-data')") == personal
    navigate("/schedule")
    current = page.locator('.dates button[aria-pressed=true]')
    current.press("ArrowRight")
    expect(current).to_be_focused()
    current.press("ArrowLeft")
    expect(current).to_have_attribute("aria-current", "date")
    button("Tambah jadwal").click()
    page.locator('dialog[open] input[name="subject"]').fill("Geometri")
    page.locator('[name="time"]').fill("11:10")
    page.locator('[name="repeat"]').select_option("weekly")
    page.locator('[name="until"]').fill("2027-01-18")
    audit(page)
    button("Simpan jadwal").click()
    expect(button("Tutup pengingat Geometri")).to_be_visible()
    page.reload(wait_until="domcontentloaded")
    expect(button("Edit jadwal Geometri")).to_be_visible()
    audit(page)
    button("Google Calendar untuk Geometri").click()
    google = page.get_by_role("link", name="Buka Google Calendar")
    expect(google).to_be_visible()
    assert "calendar.google.com/calendar/r/eventedit" in google.get_attribute("href")
    assert "FREQ%3DWEEKLY" in google.get_attribute("href")
    alarm = page.get_by_role("link", name="Unduh kalender")
    assert "VALARM" in alarm.get_attribute("href")
    page.keyboard.press("Escape")
    navigate("/")
    expect(button("Tutup pengingat Geometri")).to_be_visible()
    button("Tutup pengingat Geometri").click()
    expect(page.locator(".total strong")).to_have_text("27 mnt")
    navigate("/schedule")
    button("Edit jadwal Geometri").click()
    page.locator('[name="repeat"]').select_option("yearly")
    button("Simpan jadwal").click()
    expect(page.locator(".plan-meta").get_by_text("Tahunan", exact=True)).to_be_visible()
    button("Bulan berikutnya").click()
    expect(page.get_by_text("Belum ada jadwal")).to_be_visible()
    button("Semua").click()
    button("Hapus jadwal Geometri").click()
    button("Hapus jadwal").click()
    expect(page.get_by_text("Belum ada jadwal")).to_be_visible()
    navigate("/sessions")
    button("Hapus Kalkulus").click()
    expect(button("Urungkan")).to_be_visible()
    other = ctx.new_page()
    other.goto(origin + "/settings", wait_until="domcontentloaded")
    other.locator("input[type=file]").set_input_files(
        {"name": "empty.json", "mimeType": "application/json", "buffer": b"[]"}
    )
    other.get_by_role("button", name="Ganti data").click()
    expect(button("Urungkan")).to_have_count(0)
    expect(page.locator("article")).to_have_count(0)
    assert not errors, errors
    ctx.close()
    print(browser.browser_type.name, width, "passed", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("browser", choices=["chromium", "firefox", "webkit"])
    parser.add_argument("--origin", default="http://127.0.0.1:3388")
    args = parser.parse_args()
    with sync_playwright() as driver:
        options = {}
        if args.browser == "chromium" and os.getenv("CHROME_PATH"):
            options["executable_path"] = os.environ["CHROME_PATH"]
        engine = getattr(driver, args.browser).launch(**options)
        for size in (1440, 390, 320):
            check(engine, args.origin, size)
        engine.close()
