"""Kör efter python3 assemble.py. All trafik hanteras i testet."""

from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]


def respond(route):
    path = route.request.url.removeprefix("http://workflow.test/")
    if path == "api/state":
        revision = (
            route.request.post_data_json["rev"] + 1
            if route.request.method == "PUT"
            else 0
        )
        return route.fulfill(json={"db": None, "rev": revision})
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
    page.wait_for_selector(".horizon canvas")

    def click(action):
        page.locator(f'[data-a="{action}"]:visible').first.click()

    def advance(stamp):
        page.clock.set_fixed_time(stamp)
        page.evaluate("refreshShift()")

    click("banner")
    page.reload()
    page.wait_for_selector(".horizon.compact")
    click("banner")
    assert page.locator("#land").is_visible()
    page.evaluate(
        """() => {
      const shift = {d:"2026-12-31", code:"AR", start:"08:00", end:"16:30", rest:30, done:false};
      db.passes = [
        {...shift,id:1,d:"2026-12-30"},
        {...shift,id:2,start:"21:00",end:"06:30"},
        {...shift,id:3,d:"2027-01-02"},
        {...shift,id:4,d:"2027-01-03",code:"TB"},
        {...shift,id:5,d:"2027-01-04",code:"KO"},
        {...shift,id:6,d:"2027-01-05",code:"SJ"},
      ];
      render();
    }"""
    )
    assert "Pågående pass" in page.inner_text(".nextInfo")
    assert page.locator("#inkorg .mini button").count() == 1
    click("pass:2")
    assert not page.locator('dialog [data-a="ok:2"]').count()
    click("close")
    advance("2026-12-31T23:10:00Z")
    assert page.text_content(".calTop h1") == "Januari 2027"
    assert "Pågående pass" in page.inner_text(".nextInfo")
    assert page.locator("#inkorg .needs button").count() == 0
    assert page.inner_text(".counter b") == "0 av 1"
    click("alerts")
    assert "1 pass" in page.inner_text('[data-a="batch:2026"]')
    click("close")
    advance("2027-01-01T05:30:00Z")
    assert "Nästa pass" in page.inner_text(".nextInfo")
    click("alerts")
    assert "2 pass" in page.inner_text('[data-a="batch:2026"]')
    click("batch:2026")
    assert "årsskiftet" in page.inner_text("dialog")
    assert page.locator("#edit input[type=checkbox]").count() == 1
    page.locator('dialog [data-a="pass:2"]').click()
    click("ok:2")
    page.wait_for_function("revision===1")
    click("alerts")
    click("batch:2026")
    click("all")
    page.click('button[form="edit"]')
    page.wait_for_function("revision===2")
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
    assert page.text_content(".calTop h1") == "Januari 2027"
    click("year")
    click("choose:2028")
    assert "Kontrollera årets belopp" in page.inner_text(".summary")
    assert "kr" not in page.inner_text(".summary")
    click("year")
    click("choose:2026")
    # Låsta belopp ska komma från det sparade underlaget. Före årsgränsen
    # är beloppet högre och får inte räknas in i summan på startsidan.
    page.evaluate(
        """() => {
      db.reports = {2026:{...annualReport(), gross:18000, net:3000, trips:300}};
      db.locked = [2026];
      render();
    }"""
    )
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
                assert page.evaluate(
                    "document.documentElement.scrollWidth <= innerWidth"
                )
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate(
        """() => {
      db=seed();
      const p={start:"08:00",end:"16:30",rest:30,code:"AR",t:1,done:false};
      db.tours=[{...p,id:1,name:"Exempeltur",num:"123",days:"Alla dagar"}];
      db.passes=[
        {...p,id:1,d:"2026-12-01"},
        {...p,id:2,d:"2026-12-02",end:"17:30"},
        {...p,id:3,d:"2026-12-03",code:"TB"},
        {...p,id:4,d:"2026-12-04",code:"SJ"},
        {...p,id:5,d:"2026-12-05",code:"KO"},
        {...p,id:6,d:"2026-11-30"},
        {...p,id:7,d:"2026-12-06",code:"ÖT"},
        {...p,id:8,d:"2026-12-07",start:"22:00",end:"06:30"},
      ];
      selected="2026-12-01";
      go(0)
    }"""
    )
    assert page.locator(".needs button").count() == 3
    assert page.locator(".mini button").count() == 1
    click("agenda:2026-12-03")
    assert "Timbank" in page.inner_text("#modal")
    click("close")
    click("agenda:2026-12-08")
    assert "22:00" in page.inner_text("#modal")
    click("close")
    click("agendaMode:1")
    assert page.locator(".grid .cell").count() <= 7
    click("agendaMode:0")
    click("inbox")
    click("approveReady")
    page.wait_for_selector("#inkorg .lastEdit")
    assert page.evaluate("db.passes.filter(p=>p.done).map(p=>p.id)") == [1]
    assert page.evaluate("!find(1).travel")
    assert not page.locator('[data-a="monthTrips"]').count()
    click("agenda:2026-12-01")
    click("trip:1")
    assert page.input_value("#edit [name=service]") == "yes"
    assert page.input_value("#edit [name=depart]") == "08:00"
    assert page.input_value("#edit [name=back]") == "16:30"
    assert page.input_value("#edit [name=nextDay]") == "0"
    click("close")
    click("undo")
    page.wait_for_selector(".mini")
    assert page.evaluate("db.passes.every(p=>!p.done)")
    page.evaluate(
        """() => {
      db.tours[0].travel={service:'no',legs:'2',method:'car',km:'30',saved:'120'};
      db.passes.forEach(p=>p.done=true);
      render();
    }"""
    )
    assert "600 kr" in page.inner_text(".monthAmounts")
    assert page.evaluate("!find(6).travel && !find(2).travel")
    assert page.evaluate("annualReport().gross===750 && annualReport().pending===0")
    page.evaluate("db.dark=true;render()")
    assert page.evaluate(
        """() => {
      const cell=document.querySelector('[data-a="agenda:2026-12-01"]');
      return getComputedStyle(cell).backgroundColor===getComputedStyle(document.querySelector('.book')).backgroundColor
    }"""
    )
    # Uppgradering med en redan godkänd januari utan sparade resor.
    page.evaluate(
        """() => {
      db=seed();db.allowance="none";
      db.passes=[1,2,3].map(id=>({id,d:"2026-01-0"+id,code:"AR",start:"20:00",end:"06:30",rest:30,done:id<3}));
      year=2026;selected="2026-01-01";render()
    }"""
    )
    assert "600 kr" in page.inner_text(".monthAmounts")
    assert "Ange km" in page.inner_text(".monthAmounts")
    assert not page.locator("#inkorg .needs button").count()
    click("usual")
    page.fill("#edit [name=km]", "32")
    page.select_option("#edit [name=method]", "missing")
    page.check("[name=truckNights]")
    page.click('button[form="edit"]')
    page.wait_for_function("db.truckNights && !busy")
    click("approveReady")
    page.wait_for_function("find(3).done && !busy")
    assert "480 kr" in page.inner_text(".monthAmounts")
    assert "900 kr" in page.inner_text(".monthAmounts")
    assert page.evaluate("annualReport().pending===0 && annualReport().net===0")
    assert not page.locator(".needs button, .grid .flag").count()
    for width in (320, 390, 1081):
        page.set_viewport_size({"width": width, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    click("go:3")
    page.click(".tax-month summary")
    assert "Granska" not in page.inner_text(".tax-month")
    assert "900 kr" in page.inner_text(".tax-month summary")
    assert not errors, errors
    browser.close()
    print("Månadsväxling, nattpass, aviseringar, mobil och dator OK")
