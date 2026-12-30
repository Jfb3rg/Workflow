"""Kör i en tom testcontainer. Alla filer och arbetspass är fiktiva."""

import secrets
from io import BytesIO

from playwright.sync_api import sync_playwright
from pypdf import PdfReader

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 840})
    page.set_default_timeout(4000)
    page.clock.set_fixed_time("2027-01-05T12:00:00Z")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def pdf(name, *rows):
        page.set_content("".join("<p>" + row + "</p>" for row in rows))
        return {
            "name": name + ".pdf",
            "mimeType": "application/pdf",
            "buffer": page.pdf(),
        }

    first = pdf(
        "ett", "2026-01-30 000001 19:00-07:00 30", "2026-01-31 000002 18:00-06:00 45"
    )
    second = pdf(
        "två",
        "2026-01-30 000001 19:00-07:00 30",
        "2026-01-31 000002 19:00-06:00 30",
        "2026-02-01 000003 18:00-06:00 60",
    )
    bad = {**first, "name": "fel.pdf", "buffer": b"invalid"}
    third = pdf(
        "tre",
        "Medvind 2026-02-02 - 2026-02-02",
        "2/2 mån",
        "17:00-20:00 AR 000004",
        "20:00-20:30 RA",
        "20:30-21:30 ÖT",
        "21:30-22:30 TB",
    )
    page.goto("http://127.0.0.1:18717")
    if page.url.endswith("/login"):
        password = secrets.token_urlsafe(24)
        page.fill("[name=password]", password)
        page.fill("[name=repeat]", password)
        page.click("form button")
    page.wait_for_selector(".hero")

    def click(action):
        page.locator(f'[data-a="{action}"]:visible').first.click()

    def upload():
        click("import")
        assert page.locator("#file").evaluate("el=>el.multiple")
        page.set_input_files("#file", [first, second, bad, third])
        page.wait_for_selector("#edit")

    def text(selector):
        return page.inner_text(selector).replace("\xa0", " ")

    upload()
    assert page.locator(".importFile").count() == 3
    assert "fel.pdf" in text("dialog") and "Dubblett" in text("dialog")
    assert page.locator("#edit input:checked").count() == 3, text("dialog")
    assert page.locator("#edit input:disabled").count() == 1
    assert "2 överlappande" in text("#unresolved")
    page.check("[name=p1]")
    assert not page.locator("#unresolved").is_visible()
    page.check("[name=p3]")
    assert not page.is_checked("[name=p1]")
    assert not page.evaluate("db.passes.length")
    page.click('button[form="edit"]')
    page.wait_for_selector("dialog[open]", state="hidden")
    assert page.evaluate(
        'db.passes.length===4 && find(2).start==="19:00" && !JSON.stringify(db).includes(".pdf")'
    )
    upload()
    assert page.locator("#edit input:checked").count() == 0
    assert page.locator('button[form="edit"]').is_disabled()
    click("close")
    click("go:5")
    assert page.locator(".statMain b").all_inner_texts() == ["0 h", "0 h"]
    click("statConfirmed:0")
    assert page.locator(".statMain b").all_inner_texts() == ["23 h", "22 h"]
    click("statMode:0")
    assert page.locator(".statMain b").all_inner_texts() == ["35 h", "33 h"]
    click("statMove:1")
    assert page.locator(".statMain b").all_inner_texts() == ["4 h 30 min", "4 h"]
    assert page.locator(".statNumbers b").all_inner_texts() == [
        "1",
        "0",
        "0 h 30 min",
        "1 h",
        "1 h",
        "0 h",
        "0 h",
        "0 h",
        "0",
    ]
    click("statMode:2")
    assert page.locator(".statMain b").all_inner_texts() == ["39 h 30 min", "37 h"]
    assert page.locator(".statRow").count() == 13
    for width in [320, 390, 680, 929, 930, 1024, 1121, 1280]:
        page.set_viewport_size({"width": width, "height": 840})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.evaluate(
        """() => {
      db=seed();db.jobs=[{id:2,profile:"Test B"}];
      const p={code:'AR',start:"19:00",end:"07:00",rest:30,done:true};
      db.passes=[{...p,id:1,d:"2026-12-31"}, {...p,id:2,d:"2027-01-01",jobId:2}];
      const leave={code:"LE",start:"00:00",end:"00:00",rest:0,d:"2027-01-02"};
      db.passes.push({...leave,id:3},{...leave,id:4,jobId:2},{...leave,id:5,d:"2027-01-03",code:"SE"});
      selected="2027-01-01";statMode=0;go(5)
    }"""
    )
    assert "V. 53" in text(".statPeriod")
    assert page.locator(".statNumbers b").all_inner_texts()[-2:] == ["1 heldag", "1"]
    assert page.locator(".statMain b").all_inner_texts() == ["24 h", "23 h"]
    page.select_option("[name=jobFilter]", "2")
    assert page.locator(".statMain b").all_inner_texts() == ["12 h", "11 h 30 min"]
    click("statMode:2")
    page.select_option("[name=jobFilter]", "1")
    assert page.locator(".statMain b").all_inner_texts() == ["0 h", "0 h"]
    page.evaluate(
        """() => {
      db=seed();db.tours=[{id:1,name:"Exempel",num:"01",start:"19:00",end:"06:30",rest:30,days:"Alla dagar",travel:{extra:"no"}}];
      db.passes=Array.from({length:10},(_,i)=>({id:i+1,d:"2026-03-"+pad(i+1),t:i<5?1:-1,start:"19:00",end:"06:30",rest:30,code:"AR",done:true}));
      db.passes[5].travel={...travelDraft(db.passes[5]),extra:"no"};
      year=2026;selected="2026-03-01";go(0)
    }"""
    )
    assert "3 000 kr" in text(".monthAmounts")
    assert "3 000 kr" in text(".hero .amount")
    click("go:3")
    assert "3 000 kr" in text(".tax-groups section:last-child strong")
    assert "10 × 300 kr" in text(".nightDetails")
    assert "tidigare Nej" not in text(".tax-summary")
    page.evaluate(
        """() => {
      db.passes.push({...find(1),d:"2026-03-11",id:11,end:"05:59"},{...find(1),d:"2026-03-12",id:12,done:false});
      render()
    }"""
    )
    page.evaluate(
        """() => {
      db.passes.push({...find(1),d:"2026-03-13",id:13,done:false});
      const a=annualReport();
      a.items.find(x=>x.id===13).service.state="future";
      if (nightDetails(a).includes("3 nattpass utanför")) throw Error("Kommande pass räknades som avvikelse");
      db.passes.pop()
    }"""
    )
    page.click(".nightDetails summary")
    assert "Mars · 10 pass" in text(".nightDetails")
    assert "2 nattpass utanför" in text(".nightDetails")
    assert "Resan slutar före" in text(".nightDetails")
    assert "Bekräfta först" in text(".nightDetails")
    click("trip:11")
    assert not page.locator("select[name=extra]").count()
    click("close")
    with page.expect_download() as downloaded:
        click("pdf")
    doc = PdfReader(BytesIO(downloaded.value.path().read_bytes()))
    summary = " ".join(doc.pages[0].extract_text().split())
    assert (
        "2.2 Tjänsteresor 3 000,00" in summary
        and "10 × 300,00" in summary
        and "tidigare Nej" not in summary
    ), summary[:500]
    assert not errors, errors
    browser.close()
    print(
        "Flera filer, dubbletter, tidskrockar, jobb, statistik över årsskiftet och 2.2 i PDF OK"
    )
