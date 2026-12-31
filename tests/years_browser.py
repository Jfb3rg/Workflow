"""Kör i en tom testcontainer på port 18717. Beloppen för 2028 är påhittade."""

import secrets
from io import BytesIO

from playwright.sync_api import sync_playwright
from pypdf import PdfReader

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(4000)
    page.clock.set_fixed_time("2029-01-03T11:24:00Z")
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

    def save():
        page.click('button[form="edit"]')
        page.wait_for_selector("dialog[open]", state="hidden")

    def profile():
        before = page.evaluate("revision")
        page.click("form[data-form=profile] button")
        page.wait_for_function("revision > " + str(before))

    def export():
        with page.expect_download() as download:
            click("pdf")
        doc = PdfReader(BytesIO(download.value.path().read_bytes()))
        text = " ".join(p.extract_text() for p in doc.pages)
        urls = [
            a.get_object()["/A"]["/URI"]
            for p in doc.pages
            for a in p.get("/Annots", [])
        ]
        return text, urls

    click("go:4")
    page.select_option("[name=legs]", "2")
    page.select_option("[name=method]", "car")
    page.fill("[name=km]", "20")
    page.fill("[name=saved]", "125")
    profile()
    click("rule:new")
    page.fill("[name=incomeYear]", "2028")
    click("copy-rates")
    assert not page.is_checked("[name=verified]")
    assert page.input_value("[name=perMil]") == "25"
    page.fill("[name=perMil]", "31.50")
    page.fill("[name=threshold]", "100")
    page.fill("[name=half]", "175")
    page.fill("[name=links]", "javascript:void(0)")
    page.click('button[form="edit"]')
    assert "HTTPS" in page.inner_text("#err")
    url = "https://example.org/2028"
    page.fill("[name=links]", url)
    save()
    assert page.evaluate("!usableRates(2028) && usableRates(2027).perMil===25")
    click("go:3")
    click("year")
    click("choose:2028")
    assert "Inga kontrollerade belopp" in page.inner_text(".tax-summary")
    click("rule:2028")
    page.check("[name=verified]")
    page.fill("[name=night]", "175")
    assert not page.is_checked("[name=verified]")
    page.check("[name=verified]")
    save()
    click("go:2")
    click("editreg:new")
    page.fill("#edit [name=name]", "Testort")
    page.fill("#edit [name=num]", "000001")
    page.click(".tour-travel summary")
    assert page.input_value("#edit [name=km]") == "20"
    assert page.input_value("#edit [name=saved]") == "125"
    page.fill("#edit [name=km]", "25")
    page.select_option("#edit [name=service]", "no")
    save()
    click("go:1")
    click("new")
    page.fill("[name=d]", "2028-03-01")
    page.select_option("[name=t]", "1")
    page.check("[name=done]")
    save()
    click("go:3")
    page.click(".tax-month summary")
    click("trip:1")
    assert page.input_value("[name=km]") == "25"
    page.fill("[name=km]", "30")
    save()
    assert page.evaluate("annualReport().gross===189 && annualReport().net===89")
    click("go:4")
    page.fill("[name=km]", "51")
    profile()
    assert page.evaluate(
        'db.tours[0].travel.km==="25" && db.passes[0].travel.km==="30"'
    )
    click("go:3")
    page.evaluate("showPass(find(1))")
    click("edit:1")
    page.fill("#edit [name=rest]", "25")
    save()
    assert page.evaluate("annualReport().gross===0 && annualReport().pending===1")
    page.click(".tax-month summary")
    click("trip:1")
    assert page.input_value("#edit [name=km]") == "30"
    save()
    assert page.evaluate("annualReport().gross===189 && !find(1).previousTravel")
    click("lock")
    click("freeze")
    page.wait_for_selector("dialog[open]", state="hidden")
    page.reload()
    page.wait_for_selector(".hero")
    click("go:4")
    click("rule:2028")
    assert "låst" in page.inner_text("dialog") and not page.locator("#edit").count()
    click("close")
    click("go:3")
    click("year")
    click("choose:2028")
    assert page.evaluate("annualReport().gross===189 && annualReport().rule.half===175")
    text, urls = export()
    assert (
        url in urls
        and url in text
        and "31,50" in text
        and "189,00" in text
        and "175,00" in text
    )
    click("year")
    click("choose:2027")
    text, urls = export()
    assert url not in urls and any("2027kortversion" in u for u in urls)
    assert "25,00" in text and "15 000,00" in text
    click("year")
    click("choose:2025")
    page.evaluate(
        """() => {
        db.passes.push({id: 2, t: -1, d: '2025-04-15', start: '19:00',
            end: '06:30', code: 'AR', rest: 30, done: true});
        render();
        }"""
    )
    assert page.evaluate("annualReport().gross===255 && annualReport().trips===290")
    text, urls = export()
    assert any(u.endswith("/beloppochprocent/2025") for u in urls)
    assert any(u.endswith("utgava-35.pdf#page=11") for u in urls)
    assert "11 000,00" in text and "145,00" in text
    assert "2.2 Tjänsteresor 290,00 kr" in " ".join(text.split())
    assert "15 000,00" not in text and "2027kortversion" not in "".join(urls)
    assert not errors, errors
    browser.close()
    print("Årsregler, profil, resor, årslås och PDF OK")
