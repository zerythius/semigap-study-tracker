"""Exercise the production worker on localhost with disposable cloud services."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


origin = "http://127.0.0.1:3388"
expect.set_options(timeout=20000)


def check(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    page.goto(origin)
    expect(button("Masuk ke dashboard")).to_be_visible()
    page.wait_for_function("!!navigator.serviceWorker.controller", timeout=30000)
    manifest = page.evaluate("""async () => {
        const url = document.querySelector('link[rel="manifest"]').href;
        return (await fetch(url)).json()
    }""")
    assert manifest["display"] == "standalone"
    assert {item["url"] for item in manifest["shortcuts"]} == {"/", "/focus", "/schedule"}
    assert icons_match(page, manifest["icons"])
    cdp = context.new_cdp_session(page)
    issues = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
    assert not issues, issues
    cdp.detach()
    print("Manifest, shortcuts and icons passed", flush=True)

    context.set_offline(True)
    page.wait_for_function("!navigator.onLine", timeout=10000)
    assert page.evaluate("""async () => {
        try { await fetch('/api/health'); return false; }
        catch { return true; }
    }""")
    page.reload(wait_until="domcontentloaded")
    button("Gunakan data lokal tanpa sinkronisasi").click()
    expect(page.locator(".offline-note")).to_contain_text("Offline")
    button("Tambah sesi").click()
    page.locator('input[name="subject"]').fill("Latihan tanpa koneksi")
    button("Simpan sesi").click()
    expect(page.locator(".total strong")).to_have_text("25 mnt")
    expect(page.locator(".activity svg").first).to_be_visible()
    # Keep real network requests blocked, even if the OS reports a connection.
    page.add_init_script("Object.defineProperty(navigator, 'onLine', {value: true})")
    page.reload(wait_until="domcontentloaded")
    assert page.evaluate("navigator.onLine")
    expect(page.locator(".total strong")).to_have_text("25 mnt")
    page.get_by_role("link", name="Fokus", exact=True).click()
    expect(button("Pomodoro")).to_be_visible()
    for path in ["/sessions", "/schedule", "/settings"]:
        page.goto(origin + path, wait_until="domcontentloaded")
        expect(page.locator("main h1")).to_be_visible()
        expect(page.locator(".offline-note")).to_be_visible()
    expect(page.locator(".pwa-card")).to_contain_text("Siap digunakan offline")
    check_cache(page)
    print("Offline log, refresh, charts, navigation and cache isolation passed", flush=True)
    context.set_offline(False)
    page.goto(origin)
    expect(button("Masuk ke dashboard")).to_be_visible()
    button("Buka data lokal di perangkat ini").click()
    expect(page.locator(".total strong")).to_have_text("25 mnt")
    # On this loopback server only, publish a temporary second worker build.
    worker = Path("public/sw.js")
    original = worker.read_text()
    try:
        worker.write_text(original.replace('const version = "', 'const version = "test-', 1))
        page.evaluate("async () => { await (await navigator.serviceWorker.ready).update() }")
        expect(button("Perbarui aplikasi")).to_be_visible()
        expect(page.locator(".total strong")).to_have_text("25 mnt")
        button("Nanti").click()
        expect(button("Perbarui aplikasi")).to_have_count(0)
        page.reload()
        expect(button("Masuk ke dashboard")).to_be_visible()
        with page.expect_navigation(wait_until="domcontentloaded"):
            button("Perbarui aplikasi").click()
        page.wait_for_function("""async () => {
            const keys = (await caches.keys()).filter(k => k.startsWith("semigap-shell-"));
            return keys.length === 1 && keys[0].startsWith("semigap-shell-test-");
        }""")
        expect(button("Masuk ke dashboard")).to_be_visible()
        button("Buka data lokal di perangkat ini").click()
        expect(page.locator(".total strong")).to_have_text("25 mnt")
        print("Deferred update and local data preservation passed", flush=True)
    finally:
        worker.write_text(original)
    assert not errors, errors
    context.close()


def icons_match(page, icons):
    return page.evaluate("""async icons => (await Promise.all(icons.map(async icon => {
        const img = new Image();
        img.src = icon.src;
        await img.decode();
        return img.naturalWidth + "x" + img.naturalHeight === icon.sizes;
    }))).every(Boolean)""", icons)


def check_cache(page):
    urls = page.evaluate("""async () => {
        const keys = (await caches.keys()).filter(k => k.startsWith('semigap-shell-'));
        const cache = await caches.open(keys[0]);
        return (await cache.keys()).map(r => r.url);
    }""")
    routes = {origin + path for path in ["/", "/focus", "/schedule", "/sessions", "/settings"]}
    assert routes.issubset(urls)
    for route in routes:
        html = page.evaluate("async url => (await caches.match(url, {ignoreVary:true})).text()", route)
        assert 'name="semigap-shell"' in html and "Latihan tanpa koneksi" not in html
    for url in urls:
        assert url.startswith(origin + "/_next/static/") or url in routes or url in {
            origin + "/" + name for name in ["ridge.svg", "manifest.webmanifest",
                "semigap-192.png", "semigap-180.png", "semigap-512.png"]
        }, url


if __name__ == "__main__":
    with sync_playwright() as driver:
        engine = driver.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
        check(engine)
        engine.close()
