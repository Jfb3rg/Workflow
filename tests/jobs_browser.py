"""Två fiktiva arbetsgivare i en egen tom testcontainer på port 18717."""

import secrets
from io import BytesIO
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.clock.set_fixed_time("2027-01-05T12:00:00Z")
    page.set_default_timeout(4000)
    page.set_content("<p>2026-01-06 000001 19:00-07:00 30</p>")
    pdf = page.pdf()
    page.set_content(
        "".join(f"<p>2026-03-{d} 000001 19:00-07:00</p>" for d in ("06", "07", "08"))
    )
    week_pdf = page.pdf()
    page.goto("http://127.0.0.1:18717")
    if page.url.endswith("/login"):
        password = secrets.token_urlsafe(24)
        page.fill("[name=password]", password)
        page.fill("[name=repeat]", password)
        page.click("form button")
    page.wait_for_selector(".hero")

    def click(a):
        page.locator(f'[data-a="{a}"]:visible').first.click()

    def save():
        page.click('button[form="edit"]')
        page.wait_for_selector("dialog[open]", state="hidden")

    def choose(n):
        page.select_option("[name=jobFilter]", str(n))

    def amount():
        return page.inner_text(".monthAmounts").replace("\xa0", " ")

    def upload():
        page.set_input_files(
            "#file", {"name": "prov.pdf", "mimeType": "application/pdf", "buffer": pdf}
        )
        page.wait_for_selector("#edit")
        assert page.locator("#edit input:checked").count() == 1
        save()

    # Befintlig data från före jobbprofiler.
    page.evaluate(
        """async()=>{
      selected="2026-01-01";
      await update("Prov",()=>{
        db.profile="Jobb A";db.commute={method:"missing",km:"32",legs:"2"};
        db.tours=[{id:1,num:"000001",name:"Tur A",days:"Alla dagar",start:"19:00",end:"07:00",rest:30}];
        const p={t:1,code:"AR",start:"19:00",end:"07:00",rest:30,done:true};
        db.passes=[{...p,id:1,d:"2026-01-02"},{...p,id:2,d:"2026-02-01"},
          {id:3,d:"2026-01-06",code:"LE",done:true,freeDay:true,start:"00:00",end:"00:00",rest:0}];
      })
    }"""
    )
    assert "160 kr" in amount()
    click("newJob")
    page.fill("#edit [name=profile]", "Jobb B")
    save()
    assert page.input_value("[name=jobFilter]") == "2"
    assert not page.locator(".monthAmounts").count()
    click("go:4")
    assert page.input_value("[name=profile]") == "Jobb B"
    assert "beräknad resekostnad" in page.inner_text("[name=method]")
    page.select_option("[name=method]", "missing")
    page.fill("[name=km]", "12")
    page.click("[data-form=profile] button")
    page.wait_for_function("db.jobs[0].commute?.km==='12' && !busy")
    assert page.evaluate("db.commute.km==='32'")
    click("go:2")
    click("editreg:new")
    page.fill("#edit [name=name]", "Tur B")
    page.fill("#edit [name=num]", "000001")
    page.fill("#edit [name=start]", "19:00")
    page.fill("#edit [name=end]", "07:00")
    save()
    assert page.evaluate("db.tours.length===2 && db.tours[1].jobId===2")
    assert "Tur A" not in page.inner_text("#results")
    click("go:0")
    click("import")
    import_label = page.inner_text("dialog")
    assert "Jobb B" in import_label
    upload()
    assert page.evaluate("find(4).t===2 && find(4).jobId===2")
    click("approveReady")
    page.wait_for_function("find(4).done && !busy")
    assert "60 kr" in amount()
    choose(1)
    assert "160 kr" in amount() and "300 kr" in amount()
    assert page.evaluate("annualReport().gross===380 && annualReport().trips===900")
    click("go:3")
    assert "Alla jobb" in page.inner_text(".tax-summary")
    with page.expect_download() as downloaded:
        click("pdf")
    text = " ".join(
        p.extract_text()
        for p in PdfReader(BytesIO(downloaded.value.path().read_bytes())).pages
    )
    for value in ["Jobb A", "Jobb B", "380,00", "900,00"]:
        assert value in text
    click("go:0")
    choose(0)
    assert "220 kr" in amount() and "600 kr" in amount()
    for width in [320, 390, 929, 930, 1280]:
        page.set_viewport_size({"width": width, "height": 840})
        assert page.locator('.navItem[data-a="inbox"]').is_visible() == (width < 930)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    click("new")
    click("jobTask:2:pass")
    assert "Tur B" in page.inner_text(
        "#edit [name=t]"
    ) and "Tur A" not in page.inner_text("#edit [name=t]")
    page.fill("#edit [name=d]", "2026-01-12")
    page.select_option("#edit [name=t]", "2")
    save()
    assert page.evaluate("find(5).jobId===2")
    click("monthMenu")
    click("clearMonth")
    click("jobTask:2:clear")
    assert "Jobb B" in page.inner_text(
        "dialog"
    ) and "2 schemaposter" in page.inner_text("dialog")
    click("close")
    assert page.evaluate("db.passes.length===5")
    choose(2)
    click("monthMenu")
    click("clearMonth")
    click("doClear:2:2026-01")
    page.wait_for_function("db.passes.length===3 && !busy")
    assert page.evaluate(
        "!!find(1)&&!!find(2)&&!!find(3)&&db.tours.length===2&&jobSettings(2).commute.km==='12'"
    )
    assert (
        page.request.get("http://127.0.0.1:18717/api/backups").json()["files"][0][
            "kind"
        ]
        == "clear"
    )
    click("import")
    upload()
    assert page.evaluate("db.passes.length===4 && find(4).t===2")
    click("go:4")
    click("backup-list")
    page.locator(".backup-item", has_text="Före månadsrensning").first.click()
    page.wait_for_selector('[data-a="backup-restore"]')
    with page.expect_navigation():
        click("backup-restore")
    page.wait_for_selector(".hero")
    assert page.evaluate(
        "db.passes.length===5 && find(4).done && find(5).jobId===2 && db.tours.length===2"
    )
    # Samma vaktnummer hos båda jobben. Passet börjar på vald veckodag.
    choose(2)
    click("go:2")
    click("editreg:2")

    def pressed():
        return page.locator(".tourDays [aria-pressed=true]").evaluate_all(
            "buttons => buttons.map(b => b.getAttribute('aria-label'))"
        )

    assert pressed() == ["Alla dagar"]
    click("tourDay:7")
    save()
    assert page.evaluate("db.tours[1].days==='Söndag'")
    click("editreg:2")
    assert pressed() == ["Söndag"]
    click("tourDay:7")
    page.click('button[form="edit"]')
    assert "veckodag" in page.inner_text(".tourDays [role=alert]")
    click("tourDay:7")
    click("tourDay:5")
    save()
    assert "Fredag, Söndag" in page.inner_text("#results")
    page.reload()
    page.wait_for_selector(".hero")
    choose(2)
    click("go:2")
    click("editreg:2")
    assert pressed() == ["Fredag", "Söndag"]
    for width in [320, 540, 1280]:
        page.set_viewport_size({"width": width, "height": 800})
        assert page.locator(".inside").evaluate("el=>el.scrollWidth<=el.clientWidth")
    click("close")
    click("go:0")

    def week_preview():
        click("import")
        page.set_input_files(
            "#file",
            {"name": "vecka.pdf", "mimeType": "application/pdf", "buffer": week_pdf},
        )
        page.wait_for_selector("#edit")

    week_preview()
    assert page.locator("#edit input:checked").count() == 3
    save()
    assert page.evaluate("monthQueue().list.map(p=>p.t)") == [2, -1, 2]
    assert page.evaluate("monthQueue().ready.map(p=>p.d)") == [
        "2026-03-06",
        "2026-03-08",
    ]
    assert "Annan veckodag" in page.inner_text(".needs")
    page.locator(".needs button").first.click()
    assert "Fredag, Söndag" in page.inner_text("dialog")
    click("close")
    click("go:2")
    click("editreg:2")
    click("tourDay:0")
    assert pressed() == ["Alla dagar"]
    save()
    click("go:0")
    assert page.evaluate("monthQueue().ready.map(p=>p.rest)") == [30, 30, 30]
    week_preview()
    assert page.inner_text("#edit").count("Finns redan") == 3
    click("close")
    # Äldre pass utan fast turkoppling. Bevara godkända resor och uttrycklig rast.
    page.evaluate(
        """() => {
      db.tours[1].travel = {service:"no"};
      const base = {jobId:2,t:-1,vakt:"000001",code:"AR",start:"19:00",end:"07:00",rest:0};
      db.passes.push({...base, id:9, d:"2026-03-14",done:true},
                     {...base, id:10, d:"2026-03-21",done:false});
    }"""
    )
    assert page.evaluate("travelDraft(find(9)).service") == "no"
    click("go:2")
    click("editreg:2")
    click("tourDay:5")
    save()
    assert page.evaluate("travelDraft(find(9)).service") == "no"
    assert page.evaluate("checkPass(find(10))") == "Annan veckodag"
    click("editreg:2")
    click("tourDay:6")
    save()
    assert page.evaluate("checkPass(find(10))") == "Ändrad rast"
    assert page.evaluate("find(10).rest") == 0
    assert not errors, errors
    browser.close()
    print(
        "Jobbfilter, turer, gemensam års-PDF, rensning, återimport och återställning OK"
    )
