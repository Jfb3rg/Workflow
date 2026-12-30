"""Granska fiktiva turer i en tom testcontainer på port 18717."""

import secrets
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.clock.set_fixed_time("2027-01-05T12:00:00Z")
    page.set_default_timeout(4000)
    page.set_content(
        """<p>2026-03-06 000001 19:00-07:00 30</p>
        <p>2026-03-08 000001 20:00-08:00 45</p>
        <p>2026-03-13 000001 19:00-07:00 30</p>
        <p>2026-03-15 000002 18:30-05:00 30</p>"""
    )
    pdf = page.pdf()

    def medvind(d, weekday):
        page.set_content(
            f"""<p>Medvind 2026-03-{d} - 2026-03-{d}</p>
         <p>{d}/3 {weekday}</p><p>22:00-06:00 AR</p>"""
        )
        return page.pdf()

    first = medvind("19", "tor")
    second = medvind("20", "fre")
    page.goto("http://127.0.0.1:18717")
    if page.url.endswith("/login"):
        password = secrets.token_urlsafe(24)
        page.fill("[name=password]", password)
        page.fill("[name=repeat]", password)
        page.click("form button")
    page.wait_for_selector(".hero")

    def click(action):
        page.locator(f'[data-a="{action}"]:visible').first.click()

    def save():
        page.click('button[form="edit"]')
        page.wait_for_selector("dialog[open]", state="hidden")

    def upload(data, count):
        click("import")
        page.set_input_files(
            "#file", {"name": "prov.pdf", "mimeType": "application/pdf", "buffer": data}
        )
        page.wait_for_selector("#edit")
        assert page.locator("#edit input:checked").count() == count, page.inner_text(
            "dialog"
        )
        save()

    upload(pdf, 4)
    upload(first, 1)
    assert page.inner_text('.navItem[data-a="go:2"] b') == "3"
    assert page.evaluate("db.tours.length===0 && monthQueue().ready.length===5")
    page.reload()
    page.wait_for_selector(".hero")
    click("go:2")
    assert page.locator(".tourReview .row").count() == 3
    for width in [320, 390, 1280]:
        page.set_viewport_size({"width": width, "height": 800})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.fill("input[type=search]", "000001")
    assert page.locator(".tourReview .row").count() == 1
    page.fill("input[type=search]", "")
    click("reviewTour:1")
    assert page.input_value("[name=start]") == "19:00"
    assert page.input_value("[name=end]") == "07:00"
    assert page.locator(".tourDays [aria-pressed=true]").all_inner_texts() == [
        "Fre",
        "Sön",
    ]
    page.set_viewport_size({"width": 320, "height": 740})
    assert page.locator(".inside").evaluate("el=>el.scrollWidth<=el.clientWidth")
    page.select_option("[name=variant]", "1")
    assert (
        page.input_value("[name=rest]") == "45"
        and page.input_value("[name=start]") == "20:00"
    )
    click("close")
    assert page.evaluate("!db.tours.length")
    click("reviewTour:1")
    page.check("[name=timesOnly]")
    assert not page.locator(".tourDays").is_visible()
    save()
    assert page.evaluate(
        """() => db.tours[0].name==="Vakt 000001" && db.tours[0].timesOnly &&
       find(2).t===1 && !find(2).done && find(2).rest===45 && find(2).start==="20:00" &&
       checkPass(find(2))==="Ändrad starttid" &&
       !checkPass({...find(1),d:"2026-03-16",rest:12}) &&
       checkPass({...find(1),end:"08:00"})==="Ändrad sluttid" """
    )
    click("reviewTour:4")
    page.fill("[name=name]", "Kväll")
    save()
    assert page.evaluate(
        'db.tours[1].days==="Söndag" && checkPass({...find(4),rest:15})==="Ändrad rast"'
    )
    click("reviewTour:5")
    save()
    click("go:0")
    upload(second, 1)
    assert page.evaluate("find(6).t===3 && !tourSuggestions().length")
    page.reload()
    page.wait_for_selector(".hero")
    click("go:2")
    assert not page.locator(".tourReview").count()
    assert "Kväll" in page.inner_text("#results")
    # Äldre pass, flera jobb, frånvaro och låsta år.
    page.evaluate(
        """async () => {
      await update("Prov",()=>{
        db.jobs=[{id:2,profile:"Jobb B"}];
        const p={t:-1,code:"AR",start:"19:00",end:"07:00",rest:30,done:true,vakt:"000001"};
        db.passes.push({...p,id:7,jobId:2,d:"2026-03-28",travel:{service:"no"}},
          {...p,id:8,jobId:2,d:"2025-03-28"}, {...p,id:9,d:"2026-03-26",vakt:""},
          ...["LE","SJ","KO","TB","SE"].map((code,i)=>({...p,code,id:10+i,d:"2026-03-2"+(1+i),vakt:"00"+i})));
        db.locked.push(2025);
      })
    }"""
    )
    page.select_option("[name=jobFilter]", "1")
    assert not page.locator(".tourReview").count()
    page.select_option("[name=jobFilter]", "0")
    assert page.locator(".tourReview .row").count() == 1
    assert "Jobb B" in page.inner_text(".tourReview")
    click("reviewTour:7")
    save()
    assert page.evaluate(
        'db.tours[3].jobId===2 && find(7).done && find(7).travel.service==="no" && find(7).t===4 && find(8).t===-1 && find(1).t===1'
    )
    # Endast obekräftade pass där PDF:en saknade rast får förslagets rast.
    page.evaluate(
        """async () => {
       await update("Prov",()=>{
         const base = {t:-1,code:"AR",start:"18:00",end:"06:00",rest:0,restFromTour:true,vakt:"000003"};
         db.passes.push({...base,id:20,d:"2026-04-03"},
           {...base,id:21,d:"2026-04-10",done:true},
           {...base,id:22,d:"2026-04-17",restFromTour:false},
           {...base,id:23,d:"2026-04-24",corrected:true},
           {...base,id:24,d:"2026-04-25",vakt:"000004"},
           {...base,id:25,d:"2025-03-26",vakt:"000005"});
       })
    }"""
    )
    click("reviewTour:20")
    page.fill("[name=rest]", "40")
    save()
    assert page.evaluate("[20,21,22,23].map(id=>find(id).rest)") == [40, 0, 0, 0]
    click("reviewTour:24")
    click("hideSuggestion:24")
    page.wait_for_selector("dialog[open]", state="hidden")
    assert page.evaluate("!tourSuggestions().length && find(24).t===-1")
    click("go:4")
    click("undo")
    page.wait_for_function("!busy && tourSuggestions().length===1")
    assert not errors, errors
    browser.close()
    print("Turförslag, tider, import utan nummer, jobbfilter och låsta pass OK")
