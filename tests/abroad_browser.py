"""Kör i en tom testcontainer. Tur, egna val, PDF och årsrapport med testdata."""

from io import BytesIO
import secrets

from playwright.sync_api import sync_playwright
from pypdf import PdfReader

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844}, locale="sv-SE")
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.clock.set_fixed_time("2027-01-15T12:00:00Z")
    page.goto("http://127.0.0.1:18717")
    if page.url.endswith("/login"):
        password = secrets.token_urlsafe(24)
        page.fill("[name=password]", password)
        page.fill("[name=repeat]", password)
        page.click("form button")
    page.wait_for_selector(".hero")
    assert page.evaluate("revision===0")

    def click(action):
        page.locator(f'[data-a="{action}"]:visible').first.click()

    def fill(name, value):
        page.fill(f'#edit [name="{name}"]', value)

    def choose(name, value):
        page.select_option(f'#edit [name="{name}"]', value)

    def save():
        page.click('button[form="edit"]')
        page.wait_for_selector("dialog[open]", state="hidden")

    def total(amount):
        assert page.evaluate("annualReport().trips") == amount, errors

    def add(day):
        click("go:1")
        click("new")
        fill("d", f"2026-03-{day:02d}")
        assert page.input_value("#edit [name=service]") == "yes"
        choose("t", "1")
        page.check("#edit [name=done]")

    click("go:2")
    click("editreg:new")
    fill("name", "Testort")
    fill("num", "000123")
    fill("start", "19:00")
    fill("end", "07:00")
    save()
    add(1)
    save()
    total(300)
    click("go:2")
    click("editreg:1")
    click("takeTrip:abroad")
    choose("country", "Norge")
    fill("outbound", "2000")
    fill("inbound", "0900")
    page.click('button[form="edit"]')
    assert "gränstider" in page.inner_text("#err")
    fill("inbound", "0430")
    assert "8 h 30 min" in page.inner_text(".countryBar")
    save()
    total(300)
    add(3)
    assert page.input_value("#edit [name=country]") == "Norge"
    assert page.input_value("#edit [name=outbound]") == "20:00"
    for width in [320, 390, 1280]:
        page.set_viewport_size({"width": width, "height": 850})
        assert page.evaluate(
            "() => {let e=document.querySelector('.inside');return e.scrollWidth<=e.clientWidth}"
        )
    save()
    total(977)
    add(5)
    click("takeTrip:no")
    assert not page.locator(".foreignFields").is_visible()
    save()
    total(977)
    add(7)
    choose("country", "Finland")
    fill("inbound", "06:45")
    save()
    total(1945)
    add(9)
    page.click("#edit .tripExtras summary")
    choose("meals", "lunch")
    save()
    total(1945)
    click("go:3")
    page.click(".tax-month summary")
    click("trip:5")
    assert "måltider" in page.inner_text("#trip-math")
    page.click("#edit .tripExtras summary")
    choose("meals", "none")
    page.check("[name=complexTrip]")
    assert "färja" in page.inner_text("#trip-math")
    save()
    total(1945)
    click("trip:4")
    assert page.input_value("#edit [name=country]") == "Finland"
    assert "Finland 484 kr" in page.inner_text("#trip-math")
    save()
    total(1945)
    assert page.evaluate("!find(4).route && find(4).travel.country==='Finland'")
    # En importerad rad ska ärva turen utan att skriva en ny avvikelse.
    sample = browser.new_page()
    sample.set_content("<p>2026-03-11 000123 19:00-07:00 30</p>")
    pdf = {"name": "tur.pdf", "mimeType": "application/pdf", "buffer": sample.pdf()}
    sample.close()
    click("go:0")
    click("import")
    page.set_input_files("#file", pdf)
    page.wait_for_selector("#edit input:checked")
    save()
    click("approveReady")
    page.wait_for_function("!busy && find(6).done")
    assert page.evaluate("find(6).t===1 && !find(6).route && !find(6).travel")
    total(2622)
    click("go:3")
    click("lock")
    click("freeze")
    page.wait_for_selector("dialog[open]", state="hidden")
    page.reload()
    page.wait_for_selector(".hero")
    click("go:3")
    click("year")
    click("choose:2026")
    total(2622)
    with page.expect_download() as downloaded:
        click("pdf")
    doc = PdfReader(BytesIO(downloaded.value.path().read_bytes()))
    text = " ".join(" ".join(p.extract_text() for p in doc.pages).split())
    for s in (
        "2.2 Tjänsteresor 2 622,00",
        "Norge 527 kr",
        "Sverige 150 kr",
        "Ut ur Sverige 20:00",
        "Finland 484 kr",
        "04:30",
        "Testort",
    ):
        assert s in text, s
    urls = [
        a.get_object()["/A"]["/URI"] for p in doc.pages for a in p.get("/Annots", [])
    ]
    assert any("utlandstraktamente/2026" in u for u in urls)
    assert any("pdf#page=6" in u for u in urls)
    assert not errors, errors
    browser.close()
    print("Inrikes, gränstider, avvikelser, skyddade pass, låst år och PDF OK")
