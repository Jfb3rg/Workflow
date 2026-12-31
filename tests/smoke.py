"""Kör i en tom, tillfällig testcontainer på port 18717."""

from playwright.sync_api import sync_playwright
from pathlib import Path
import tempfile
import secrets

with sync_playwright() as pw, tempfile.TemporaryDirectory() as out:
    b = pw.chromium.launch()
    p = b.new_page(viewport={"width": 390, "height": 844})
    p.set_default_timeout(3000)
    p.on("pageerror", lambda e: print(e, flush=True))
    p.set_content(
        "<p>2026-12-20 000123 21:00-05:30 30</p><p>2026-12-21 000123 21:00-05:30 30</p>"
    )
    pdf = Path(out) / "schema.pdf"
    p.pdf(path=pdf)
    p.goto("http://127.0.0.1:18717")
    network = p.url.endswith("/login")
    if network:
        password = secrets.token_urlsafe(24)
        p.fill("[name=password]", password)
        p.fill("[name=repeat]", password)
        p.click("form button")

    def click(a):
        p.locator('[data-a="' + a + '"]:visible').first.click()

    def fill(a, v):
        p.fill("[name=" + a + "]", v)

    def submit():
        p.click("button[form]")
        p.wait_for_selector("dialog[open]", state="hidden")

    p.wait_for_selector(".hero")
    assert p.evaluate("revision===0")
    # Bara faktisk arbetstid får göra ett blandat pass till ett nattpass.
    for number in ("", "000099"):
        result = p.evaluate(
            """num=>{
          const blocks=[
            {code:"AR",start:"15:00",end:"19:00",minutes:240,num},
            {code:"TB",start:"19:00",end:"21:00",minutes:120,num},
            {code:"KO",start:"21:00",end:"23:00",minutes:120,num},
            {code:"SJ",start:"23:00",end:"02:00",minutes:180,num}
          ];
          const pass={code:"AR",d:"2020-01-03",start:"15:00",end:"02:00",blocks,work:240,overtime:0,rest:0};
          const nonwork={...pass,code:"TB",start:"19:00",work:0,blocks:blocks.slice(1)};
          return [ledger([pass]),night(pass),pending(nonwork),night(nonwork),shortCode(nonwork),ledger([nonwork]).days,leaveDetail(pass)]
        }""",
            number,
        )
        assert result[0] == dict(
            work=240, ot=0, rest=0, tb=120, ko=120, sj=180, days=1, free=0
        )
        assert result[1:6] == [False, False, False, "Tb+Ko+Sj", 0]
        assert "Sjukfrånvaro 3 h" in result[6]
    click("go:2")
    click("editreg:new")
    fill("name", "Testort")
    fill("num", "000123")
    fill("start", "21:00")
    fill("end", "05:30")
    submit()
    click("go:1")
    click("new")
    fill("d", "2026-12-01")
    p.select_option("[name=t]", "1")
    p.check("[name=done]")
    submit()
    p.reload()
    p.wait_for_selector(".hero")
    assert p.evaluate(
        'db.passes.length===1 && dur(db.passes[0])===480 && db.tours[0].name==="Testort"'
    )
    click("import")
    p.set_input_files("#file", pdf)
    p.wait_for_selector("#edit")
    assert p.locator("#edit input:checked").count() == 2
    submit()
    click("import")
    p.set_input_files("#file", pdf)
    p.wait_for_selector("#edit")
    assert p.locator("#edit input:disabled").count() == 2
    click("close")
    assert p.evaluate("db.passes.length===3")
    for v in range(5):
        click("go:" + str(v))
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    with p.expect_download() as download:
        click("backup")
    assert download.value.path().read_bytes().startswith(b"SQLite format 3")
    click("go:3")
    click("year")
    click("choose:2026")
    sources = p.locator(".tax-sources")
    assert "Inget traktamente" in sources.inner_text()
    links = sources.locator("a")
    assert links.count() == 6
    assert sources.locator('a[href$="/327486.html"]').count() == 1
    for link in links.all():
        assert link.get_attribute("href").startswith(
            ("https://www.skatteverket.se/", "https://www4.skatteverket.se/")
        )
        assert link.get_attribute("target") == "_blank"
        assert "noreferrer" in link.get_attribute("rel").split()
    assert sources.locator('a[href$=".pdf#page=11"]').count() == 1
    click("year")
    click("choose:2025")
    assert sources.locator('a[href$="utgava-35.pdf#page=11"]').count() == 1
    assert sources.locator('a[href$="/beloppochprocent/2025"]').count() == 1
    assert sources.locator('a[href*="utgava-36"]').count() == 0
    sources.get_by_role("button", name="Ändra förval för traktamente").click()
    assert p.input_value("[name=allowance]") == "none"
    p.click("#profile details summary")
    p.select_option("[name=allowance]", "varies")
    p.get_by_role("button", name="Spara profil").click()
    p.wait_for_function(
        'document.querySelector("#toast").textContent === "Profilen har sparats."'
    )
    p.reload()
    click("go:3")
    assert "Varierar mellan turerna" in sources.inner_text()
    if network:
        click("go:4")
        # En andra enhet ska förlora sin session efter bytet.
        other = b.new_page()
        other.goto("http://127.0.0.1:18717/login")
        other.fill("[name=password]", password)
        other.click("form button")
        other.wait_for_selector(".hero")
        state_url = "http://127.0.0.1:18717/api/state"
        assert other.request.get(state_url).status == 200
        before = p.request.get(state_url).json()["db"]
        p.set_viewport_size({"width": 320, "height": 740})
        click("changePassword")
        new = secrets.token_urlsafe(15)
        fill("current", secrets.token_urlsafe(12))
        fill("password", new)
        fill("repeat", new + "x")
        p.click('button[form="edit"]')
        assert "överens" in p.inner_text("#err")
        fill("repeat", new)
        p.click('button[form="edit"]')
        p.wait_for_function(
            'document.querySelector("#err").textContent.includes("Nuvarande")'
        )
        fill("current", password)
        submit()
        assert p.request.get(state_url).json()["db"] == before
        assert other.request.get(state_url).status == 401
        other.close()
        click("logout")
        p.wait_for_url("**/login")
        assert p.request.get("http://127.0.0.1:18717/api/backup").status == 401
        p.fill("[name=password]", password)
        p.click("form button")
        p.wait_for_selector("[role=alert]")
        p.fill("[name=password]", new)
        p.click("form button")
        p.wait_for_selector(".hero")
        assert p.evaluate("db.passes.length===3")
    p.set_viewport_size({"width": 320, "height": 740})
    click("go:4")
    click("jump:appearance")
    assert p.locator(".themeTile").count() == 11
    assert p.evaluate("currentTheme().id==='light'")
    for i in [*range(3, 11), 2]:
        click(f"theme:{i}")
        p.wait_for_function(
            f"!busy && document.documentElement.dataset.theme===themeChoices[{i}].id"
        )
        assert p.locator("html.dark.fx .themeTile[aria-pressed=true]").count() == 1
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    p.reload()
    p.wait_for_selector('html.fx[data-theme="y2k"] .hero')
    p.emulate_media(reduced_motion="reduce")
    assert p.evaluate("getComputedStyle(document.body,'::after').animationName==='none'")
    click("go:4")
    click("effects")
    p.wait_for_function("db.effects===false && !busy")
    p.reload()
    p.wait_for_selector('html.neonTheme:not(.fx)[data-theme="y2k"] .hero')
    p.set_viewport_size({"width": 1280, "height": 800})
    click("go:4")
    click("theme:1")
    p.wait_for_selector("html.dark:not(.neonTheme) .themeTile")
    click("theme:0")
    p.wait_for_selector("html:not(.dark) .themeTile")
    b.close()
    print("OK")
