"""Kör i en tom testinstans. Använder endast påhittade uppgifter."""

import secrets
from pathlib import Path
from subprocess import check_output
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

with sync_playwright() as pw, TemporaryDirectory() as out:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(3500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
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
        page.fill(f"[name={name}]", value)

    def select(name, value):
        page.select_option(f"[name={name}]", value)

    def save():
        page.click('button[form="edit"]')
        page.wait_for_selector("dialog[open]", state="hidden")

    click("go:2")
    click("editreg:new")
    fill("name", "Testort")
    fill("num", "000789")
    fill("start", "17:00")
    fill("end", "07:00")
    page.click(".tour-travel summary")
    select("legs", "2")
    select("method", "car")
    fill("km", "32")
    fill("saved", "120")
    click("takeTrip:yes")
    fill("purpose", "Leverans")
    fill("depart", "17:30")
    fill("back", "06:00")
    fill("homeKm", "51")
    fill("baseKm", "60")
    assert not page.locator("[name=extra]").count()
    page.click("#edit .tripExtras summary")
    select("meals", "none")
    select("lodging", "none")
    save()
    click("go:1")
    click("new")
    fill("d", "2026-01-03")
    select("t", "1")
    page.check("[name=done]")
    save()
    click("go:3")
    page.click(".tax-month summary")
    click("trip:1")
    assert "300 kr" in page.inner_text("#trip-math"), page.inner_text("#trip-math")
    assert page.evaluate(
        'document.querySelector(".inside").scrollWidth <= document.querySelector(".inside").clientWidth'
    )
    save()
    assert page.evaluate("annualReport().gross===160 && annualReport().trips===300")
    for w in [320, 390, 1280]:
        page.set_viewport_size({"width": w, "height": 900})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    with page.expect_download() as download:
        click("pdf")
    doc = Path(out) / "tax.pdf"
    download.value.save_as(doc)
    text = check_output(["pdftotext", "-layout", doc, "-"]).decode()
    for part in ["300,00", "160,00", "Testort", "Leverans", "2.1", "2.2"]:
        assert part in text, text
    page.reload()
    page.wait_for_selector(".hero")
    assert page.evaluate("db.passes[0].travel.homeKm==='51'")
    click("go:1")
    click("new")
    fill("d", "2026-01-05")
    select("t", "1")
    page.check("[name=done]")
    save()
    click("go:3")
    assert page.evaluate("!db.passes[1].travel && annualReport().pending===0")
    assert page.evaluate("annualReport().gross===320 && annualReport().trips===600")
    click("year")
    click("choose:2026")
    page.click(".tax-month summary")
    click("trip:2")
    select("legs", "0")
    click("takeTrip:no")
    save()
    assert page.evaluate("annualReport().gross===160 && annualReport().trips===300")
    # Befintlig januari utan ifyllda resor visas direkt även efter omstart.
    page.evaluate(
        """() => {
      db=seed();db.allowance="none";
      db.passes=[1,2].map(id=>({id,d:"2026-01-0"+id,code:"AR",start:"18:00",end:"07:00",rest:30,done:true}));
      selected="2026-01-01";year=2026;render();
    }"""
    )
    click("usual")
    fill("km", "32")
    save()
    assert page.evaluate(
        "annualReport().estimatedTrips===0 && annualReport().trips===600"
    )
    with page.expect_download() as download:
        click("pdf")
    download.value.save_as(doc)
    text = check_output(["pdftotext", "-layout", doc, "-"]).decode()
    assert "Uppskattat" in text and "600,00" in text and "320,00" in text
    click("usual")
    select("method", "missing")
    assert not page.locator("[name=truckNights]").count()
    save()
    page.reload()
    page.wait_for_selector(".hero")
    click("go:3")
    click("year")
    click("choose:2026")
    assert page.evaluate(
        "annualReport().gross===320 && annualReport().trips===600 && annualReport().pending===0"
    )
    with page.expect_download() as download:
        click("pdf")
    download.value.save_as(doc)
    text = check_output(["pdftotext", "-layout", doc, "-"]).decode()
    assert (
        "Uppskattat" not in text
        and "600,00" in text
        and "320,00" in text
        and "18:00" in text
    )
    page.evaluate(
        """() => {
      db.tours=[{id:1,name:"Exempel",num:"001",travel:{extra:"no"}}];
      db.passes.push({...find(1),id:3,d:"2026-01-04",t:1});
      render()
    }"""
    )
    with page.expect_download() as download:
        click("pdf")
    download.value.save_as(doc)
    text = check_output(["pdftotext", "-layout", doc, "-"]).decode()
    assert "900,00" in text and "300,00" in text and "tidigare Nej" not in text
    assert not errors, errors
    browser.close()
    print("Resor och PDF OK")
