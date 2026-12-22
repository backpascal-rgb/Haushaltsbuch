"""Durchgehender Test im iPhone-Format (Playwright, Chromium).
Aufruf: python e2e.py [--shots ordner]
Optional: Umgebungsvariable CHROME=/pfad/zu/chrome für ein vorhandenes Chrome."""
import asyncio, os, sys, subprocess, socket, time, tempfile, pathlib
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent
SHOTS = sys.argv[sys.argv.index("--shots") + 1] if "--shots" in sys.argv else None
CSV = """"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"Betrag";"Waehrung";"Info"
"DE1";"28.11.26";"28.11.26";"KARTENZAHLUNG";"REWE SAGT DANKE 1234";"REWE Markt GmbH";"DE9";"-45,67";"EUR";"Umsatz gebucht"
"DE1";"27.11.26";"27.11.26";"GUTSCHR. UEBERWEISUNG";"Gehalt November";"Firma XY GmbH";"DE9";"3.210,00";"EUR";"Umsatz gebucht"
"DE1";"26.11.26";"26.11.26";"LASTSCHRIFT";"Netflix.com";"PayPal Europe";"DE9";"-13,99";"EUR";"Umsatz gebucht"
"DE1";"25.11.26";"25.11.26";"UEBERWEISUNG";"Umbuchung Tagesgeld";"Max Muster";"DE9";"-500,00";"EUR";"Umsatz gebucht"
"DE1";"24.11.26";"24.11.26";"KARTENZAHLUNG";"Hofladen Meier";"Hofladen Meier";"DE9";"-12,00";"EUR";"Umsatz gebucht"
"DE1";"20.11.26";"20.11.26";"KARTENZAHLUNG";"Hofladen Meier sagt danke";"Hofladen Meier";"DE9";"-8,50";"EUR";"Umsatz gebucht"
"DE1";"01.11.26";"01.11.26";"DAUERAUFTRAG";"Miete November";"Vermieter Schulz";"DE9";"-850,00";"EUR";"Umsatz gebucht"
"DE1";"30.11.26";"30.11.26";"KARTENZAHLUNG";"Aral Tankstelle";"ARAL";"DE9";"-60,00";"EUR";"Umsatz vorgemerkt"
"""

def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

errors = []
async def shot(pg, name, full=False):
    if SHOTS: await pg.screenshot(path=os.path.join(SHOTS, name + ".png"), full_page=full)

async def swipe(pg, sel, dx):
    await pg.locator(sel).first.evaluate("e => e.scrollIntoView({block: 'center'})")
    box = await pg.locator(sel).first.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    await pg.mouse.move(x, y); await pg.mouse.down()
    for i in range(1, 11): await pg.mouse.move(x + dx * i / 10, y); await pg.wait_for_timeout(15)
    await pg.mouse.up(); await pg.wait_for_timeout(350)

async def main():
    port = free_port()
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    tmp = tempfile.mkdtemp(); csv = os.path.join(tmp, "bank.csv")
    open(csv, "wb").write(CSV.encode("cp1252"))
    if SHOTS: os.makedirs(SHOTS, exist_ok=True)
    try:
        async with async_playwright() as p:
            kw = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
            b = await p.chromium.launch(args=["--no-sandbox"], **kw)
            ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, accept_downloads=True, locale="de-DE", timezone_id="Europe/Berlin")
            pg = await ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
            pg.on("console", lambda m: errors.append("CONSOLE " + m.text) if m.type == "error" else None)
            await pg.goto(f"http://127.0.0.1:{port}/")
            # Einrichten
            await pg.wait_for_selector("#p1"); await shot(pg, "01-setup")
            await pg.fill("#p1", "kurz"); await pg.fill("#p2", "kurz"); await pg.click("#lgo")
            assert "10 Zeichen" in await pg.inner_text("#lerr")
            await pg.fill("#p1", "mein geheimes buch"); await pg.fill("#p2", "mein geheimes buch"); await pg.click("#lgo")
            await pg.wait_for_selector("#rkv", timeout=60000); rk = await pg.inner_text("#rkv")
            await shot(pg, "02-key"); await pg.check("#ack"); await pg.click("#lgo")
            # Konten
            await pg.wait_for_selector("[data-ob]"); await shot(pg, "03-onboard")
            await pg.fill('[data-ob="giro"]', "2.180,00"); await pg.fill('[data-ob="spar"]', "22430"); await pg.fill('[data-ob="depot"]', "24.310,00"); await pg.click("#lgo")
            await pg.wait_for_selector("#app:not([hidden])")
            # Import
            await pg.click('.tabs [data-v="import"]'); await pg.set_input_files("#iFile", csv); await pg.wait_for_selector(".irow")
            assert "vorgemerkt" in await pg.inner_text("#view")
            await pg.locator(".irow", has_text="Hofladen").first.locator("select").select_option("Lebensmittel")
            await shot(pg, "05-import", True)
            await pg.click("#iGo"); await pg.wait_for_timeout(300)
            # Budget
            await pg.click('.tabs [data-v="budget"]'); await pg.click("#bAdd"); await pg.click('[data-nc="Lebensmittel"]')
            await pg.fill("#bB", "300"); await pg.click("#bSave")
            await pg.click("#bAdd"); await pg.click('[data-nc="Restaurant"]'); await pg.fill("#bB", "50"); await pg.click("#bSave")
            await pg.click("#bAdd"); await pg.click('[data-nc="Wohnen"]'); await pg.fill("#bB", "850"); await pg.click("#bSave")
            await pg.click("#rAdd"); await pg.fill("#rN", "Kfz-Versicherung"); await pg.fill("#rA", "480"); await pg.click("#rSave")
            # Buchungen im aktuellen Monat
            await pg.click('.tabs [data-v="home"]')
            await pg.evaluate("document.querySelector('#mNext') && 0")
            while (await pg.inner_text("#ttl span")) != await pg.evaluate("new Date().toLocaleDateString('de-DE',{month:'long',year:'numeric'})"):
                await pg.click("#mNext")
            await pg.click("#plusBtn"); await pg.fill("#eAmt", "23,40"); await shot(pg, "07a-fav")
            if await pg.locator("#eAll").count(): await pg.click("#eAll")
            await pg.click('#sheetPanel [data-c="Restaurant"]'); await pg.check("#eTpl"); await pg.fill("#eMemo", "Pizza"); await pg.click("#eSave")
            await pg.click("#plusBtn"); await pg.fill("#eAmt", "100"); await pg.click("#eSplit")
            await pg.select_option('[data-sc="0"]', "Lebensmittel"); await pg.fill('[data-sa="0"]', "60"); await pg.select_option('[data-sc="1"]', "Drogerie"); await pg.fill('[data-sa="1"]', "40")
            await shot(pg, "06-split"); await pg.click("#eSave")
            await pg.wait_for_timeout(200)
            # Vorlage per Tipp
            await pg.click("#plusBtn"); await pg.wait_for_selector("[data-tpl]"); await shot(pg, "07-quick"); await pg.click("[data-tpl]")
            await pg.wait_for_timeout(300)
            await shot(pg, "08-home"); await shot(pg, "08-home-full", True)
            n_rows = await pg.locator("#view .sw").count(); assert n_rows >= 3, n_rows
            # Tippen = Detail
            await pg.locator("#view .row").first.click(); await pg.wait_for_selector(".dhead"); await shot(pg, "09-detail"); await pg.click("#sheetPanel [data-close]")
            # Rechts wischen = bearbeiten
            await swipe(pg, "#view .row", 160); await pg.wait_for_selector("#eF"); assert "bearbeiten" in await pg.inner_text("#sheetTitle"); await pg.click("#sheetPanel [data-close]")
            # Links wischen ganz = löschen, rückgängig
            await swipe(pg, "#view .row", -260); await pg.wait_for_timeout(300)
            assert await pg.locator("#view .sw").count() == n_rows - 1
            await pg.click("#tbtn"); await pg.wait_for_timeout(200); assert await pg.locator("#view .sw").count() == n_rows
            # Links wischen halb = Knopf
            await swipe(pg, "#view .row", -90); await shot(pg, "10-swipe")
            assert "open" in (await pg.locator("#view .sw").first.get_attribute("class"))
            await pg.locator("#view .sw.open .swd").click(position={"x": 160, "y": 25}); await pg.wait_for_timeout(250); assert await pg.locator("#view .sw").count() == n_rows - 1
            await pg.click("#tbtn")
            # Kacheln
            await pg.click('.tabs [data-v="home"]'); await pg.evaluate("window.scrollTo(0,0)")
            home = await pg.inner_text("#view"); assert "bleiben dir bisher" in home or "fehlen dir bisher" in home, home
            assert "Konten" in home and "Pizza" in home and "Heute noch frei" not in home
            # Buchungen + Heatmap (November)
            await pg.click('.tabs [data-v="list"]')
            while (await pg.inner_text("#ttl span")) != "November 2026": await pg.click("#mPrev")
            await pg.wait_for_timeout(150); await shot(pg, "12-list", True)
            await pg.click('[data-day="2026-11-24"]'); assert await pg.locator("#lres .sw").count() == 1; await pg.click('.tabs [data-v="list"]')
            # Budgets
            await pg.click('.tabs [data-v="budget"]'); await pg.wait_for_timeout(150); await shot(pg, "13-budget", True)
            await pg.click('.ring[data-b="Restaurant"]'); await pg.check("#bR"); await pg.click("#bSave")
            # Menü + Vermögen + Depotwert
            await pg.click("#menuBtn"); await pg.wait_for_timeout(250); await shot(pg, "14-drawer")
            await pg.click('[data-go="wealth"]'); await pg.click('[data-dep="depot"]'); await pg.fill("#sV", "25.000"); await pg.click("#sSave")
            await pg.wait_for_timeout(150); await shot(pg, "15-wealth", True)
            # Kategorie-Look
            await pg.click("#menuBtn"); await pg.click('[data-go="cats"]'); await pg.click('[data-look="Lebensmittel"]'); await pg.click('[data-col="3"]'); await pg.click('[data-ic="tree"]'); await shot(pg, "16-look"); await pg.click("#lSave")
            await pg.locator('[data-rn="out"]').nth(1).fill("Supermarkt"); await pg.locator('[data-rn="out"]').nth(1).press("Enter"); await pg.locator('[data-rn="out"]').nth(1).blur(); await pg.wait_for_timeout(200)
            # Sicherung
            await pg.click("#menuBtn"); await pg.click('[data-go="backup"]')
            # Abgebrochenes Teilen zählt nicht als Sicherung
            await pg.evaluate("() => { navigator.canShare = () => true; navigator.share = async () => { throw new DOMException('x', 'AbortError'); }; }")
            await pg.click("#bMake"); await pg.wait_for_timeout(500); assert "noch nie" in await pg.inner_text("#view")
            await pg.evaluate("navigator.canShare = undefined")
            async with pg.expect_download() as dl: await pg.click("#bMake")
            bk = os.path.join(tmp, "backup.json"); await (await dl.value).save_as(bk)
            # Beschädigte Sicherung ändert nichts
            bad = os.path.join(tmp, "kaputt.json"); open(bad, "w").write('{"format":"haushaltsbuch-backup","v":1,"meta":{"v":1,"salt":"AAAA"}}')
            await pg.set_input_files("#bFile", bad); await pg.wait_for_selector("#toast.show >> text=nichts geändert")
            assert await pg.evaluate("import('./db.js').then(async d => !!(await d.kvGet('meta')) && !!(await d.kvGet('data')))")
            # Lesbare Sicherung einspielen und doch zurück zum vorherigen Stand
            pg.once("dialog", lambda d: asyncio.ensure_future(d.accept())); await pg.set_input_files("#bFile", bk)
            await pg.wait_for_selector("#undoRestore"); await pg.click("#undoRestore"); await pg.wait_for_selector("#lerr >> text=vorheriger Stand")
            await pg.fill("#p1", "mein geheimes buch"); await pg.click("#lgo"); await pg.wait_for_selector("#app:not([hidden])", timeout=60000)
            assert not await pg.evaluate("import('./db.js').then(d => d.kvGet('before_restore'))")
            # Sperren, falsches/richtiges Passwort, vergessen
            await pg.click("#lockBtn"); await pg.wait_for_selector("#p1")
            await pg.fill("#p1", "falsches passwort"); await pg.click("#lgo"); await pg.wait_for_selector("#lerr:not(:empty)", timeout=60000)
            await pg.fill("#p1", "mein geheimes buch"); await pg.click("#lgo"); await pg.wait_for_selector("#app:not([hidden])", timeout=60000)
            await pg.click("#lockBtn"); await pg.click("#forgot"); await pg.fill("#rk", rk.lower()); await pg.fill("#p1", "ganz neues passwort"); await pg.fill("#p2", "ganz neues passwort"); await pg.click("#lgo")
            await pg.wait_for_selector("#app:not([hidden])", timeout=60000)
            # Löschen + Wiederherstellen
            await pg.click("#menuBtn"); await pg.click('[data-go="about"]')
            pg.once("dialog", lambda d: asyncio.ensure_future(d.accept("LÖSCHEN"))); await pg.click("#wipe")
            await pg.wait_for_selector("#restoreFile", state="attached"); await pg.set_input_files("#restoreFile", bk)
            await pg.wait_for_selector("#forgot"); await pg.fill("#p1", "mein geheimes buch"); await pg.click("#lgo"); await pg.wait_for_selector("#app:not([hidden])", timeout=60000)
            txt = await pg.inner_text("#view"); assert "Supermarkt" in txt or await pg.locator("#view .sw").count() >= 2
            # Dunkel
            await pg.emulate_media(color_scheme="dark"); await pg.wait_for_timeout(150); await shot(pg, "17-dark")
            await pg.click('.tabs [data-v="budget"]'); await pg.wait_for_timeout(150); await shot(pg, "18-dark-budget", True)
            await b.close()
    finally:
        srv.terminate()
    if errors: print("\n".join(errors)); sys.exit(1)
    print("E2E ok")

asyncio.run(main())
