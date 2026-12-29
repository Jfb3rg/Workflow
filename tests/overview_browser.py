"""Kör efter python3 assemble.py. All trafik hanteras i testet."""

from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]


def respond(route):
    path = route.request.url.removeprefix("http://workflow.test/")
    if path == "api/state":
        return route.fulfill(json={"db": None, "rev": int(route.request.method == "PUT")})
    if path in ("workflow.png", "icon.svg"):
        return route.fulfill(path=root / "static" / path)
    if not path:
        return route.fulfill(path=root / "dist/index.html")
    route.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", respond)
    page.set_default_timeout(4000)
    page.clock.set_fixed_time("2026-12-31T21:30:00Z")
    page.goto("http://workflow.test/")
    page.wait_for_selector(".welcome")

    def click(action):
        page.locator(f'[data-a="{action}"]:visible').first.click()

    def advance(stamp):
        page.clock.set_fixed_time(stamp)
        page.evaluate("refreshShift()")

    page.evaluate("""() => {
      const shift = {d:"2026-12-31", code:"AR", start:"08:00", end:"16:30", rest:30, done:false};
      db.passes = [
        {...shift,id:1},
        {...shift,id:2,start:"21:00",end:"06:30"},
        {...shift,id:3,d:"2027-01-02"},
        {...shift,id:4,d:"2027-01-03",code:"TB"},
        {...shift,id:5,d:"2027-01-04",code:"KO"},
        {...shift,id:6,d:"2027-01-05",code:"SJ"},
      ];
      render();
    }""")
    assert page.inner_text(".nextcard h2") == "Pågående pass"
    assert page.inner_text(".count") == "1"
    click("pass:2")
    assert not page.locator('dialog [data-a="ok:2"]').count()
    click("close")
    advance("2026-12-31T23:10:00Z")
    assert page.inner_text(".period h2") == "Januari 2027"
    assert page.inner_text(".nextcard h2") == "Pågående pass"
    assert page.inner_text(".count") == "0"
    assert page.inner_text('[data-a="metric:1"] b') == "1"
    click("alerts")
    assert "1 pass" in page.inner_text('[data-a="batch:2026"]')
    click("close")
    advance("2027-01-01T05:30:00Z")
    assert page.inner_text(".nextcard h2") == "Nästa pass"
    click("alerts")
    assert "2 pass" in page.inner_text('[data-a="batch:2026"]')
    click("batch:2026")
    click("all")
    page.click('button[form="edit"]')
    page.wait_for_function("revision===1")
    assert page.evaluate("year===2027 && find(1).done && find(2).done && !find(3).done")
    click("period:-1")
    assert page.inner_text("#announcement") == "December 2026"
    assert page.inner_text(".workchart b") == "17 h"
    assert page.inner_text(".bar.hot") == "Dec"
    click("metric:2")
    assert page.evaluate("filter===2 && ym(selected)==='2026-12'")
    assert page.locator(".rows .row").count() == 1
    click("move:1")
    click("go:0")
    assert page.inner_text(".period h2") == "Januari 2027"
    click("year")
    click("choose:2028")
    assert "Kontrollera årets belopp" in page.inner_text(".summary")
    assert "kr" not in page.inner_text(".summary")
    click("year")
    click("choose:2026")
    # Låsta belopp ska komma från det sparade underlaget. Före årsgränsen
    # är beloppet högre och får inte räknas in i summan på startsidan.
    page.evaluate("""() => {
      db.reports = {2026:{...annualReport(), gross:18000, net:3000, trips:300}};
      db.locked = [2026];
      render();
    }""")
    assert page.inner_text(".amount strong").replace("\xa0", " ") == "3 300 kr"
    page.locator(".amount").click()
    assert "18 000 kr" in page.inner_text(".tax-summary").replace("\xa0", " ")
    click("go:0")
    for dark in (True, False):
        page.evaluate("dark => { db.dark = dark; render() }", dark)
        for width in (320, 390, 768, 1081, 1360):
            page.set_viewport_size({"width": width, "height": 844})
            for view in (0, 1, 2, 3):
                click(f"go:{view}")
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    browser.close()
    print("Månadsväxling, nattpass, aviseringar, mobil och dator OK")
