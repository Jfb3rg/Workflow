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
        assert link.get_attribute("href").startswith(("https://www.skatteverket.se/", "https://www4.skatteverket.se/"))
        assert link.get_attribute("target") == "_blank"
        assert "noreferrer" in link.get_attribute("rel").split()
    assert sources.locator('a[href$=".pdf#page=11"]').count() == 1
    click("year")
    click("choose:2025")
    assert sources.locator('a[href*=".pdf"]').count() == 0
    sources.get_by_role("button", name="Ändra förval för traktamente").click()
    assert p.input_value("[name=allowance]") == "none"
    p.click("#profile details summary")
    p.select_option("[name=allowance]", "varies")
    p.get_by_role("button", name="Spara profil").click()
    p.wait_for_function('document.querySelector("#toast").textContent === "Profilen har sparats."')
    p.reload()
    click("go:3")
    assert "Varierar mellan turerna" in sources.inner_text()
    if network:
        click("go:4")
        click("logout")
        p.wait_for_url("**/login")
        assert p.request.get("http://127.0.0.1:18717/api/backup").status == 401
        p.fill("[name=password]", password)
        p.click("form button")
        p.wait_for_selector(".hero")
        assert p.evaluate("db.passes.length===3")
    b.close()
    print("OK")
