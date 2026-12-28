"""Tom separat testcontainer på port 18717 med en egen skrivbar /backup."""

import secrets

from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    p = browser.new_page(viewport={"width": 390, "height": 844})
    p.set_default_timeout(5000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto("http://127.0.0.1:18717")
    password = secrets.token_urlsafe(24)
    assert p.request.get("http://127.0.0.1:18717/api/backups").status == 401
    p.fill("[name=password]", password)
    p.fill("[name=repeat]", password)
    p.click("form button")
    p.wait_for_selector(".hero")
    assert p.evaluate("revision===0")

    def click(action):
        p.locator(f'[data-a="{action}"]:visible').first.click()

    def profile(value):
        rev = p.evaluate("revision")
        p.fill("[name=profile]", value)
        p.click("form[data-form=profile] button")
        p.wait_for_function("revision>" + str(rev))

    click("go:4")
    p.wait_for_function('backupInfo?.target==="external"')
    for w in [320, 390, 1280, 390]:
        p.set_viewport_size({"width": w, "height": 844})
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    click("backup-config")
    click("backup-check")
    p.wait_for_function(
        'document.querySelector("#probe")?.textContent.includes("läsas")'
    )
    p.fill("[name=clock]", "00:00")
    p.fill("[name=keep]", "5")
    p.click("button[form=edit]")
    p.wait_for_selector("dialog[open]", state="hidden")
    profile("Första testet")
    click("backup-now")
    p.wait_for_function('backupInfo.files.some(x=>x.kind==="manual")')
    with p.expect_download() as downloaded:
        click("backup")
    path = downloaded.value.path()
    profile("Andra testet")
    click("backup-list")
    p.locator(".backup-item", has_text="Manuell").first.click()
    p.wait_for_selector('[data-a="backup-restore"]')
    assert p.evaluate('db.profile==="Andra testet"')
    with p.expect_navigation():
        click("backup-restore")
    p.wait_for_selector(".hero")
    assert p.evaluate('db.profile==="Första testet"')
    click("go:4")
    p.wait_for_function('backupInfo?.files.some(x=>x.kind==="before")')
    click("backup-config")
    p.select_option("[name=target]", "local")
    p.uncheck("[name=enabled]")
    p.click("button[form=edit]")
    p.wait_for_selector("dialog[open]", state="hidden")
    click("backup-now")
    p.wait_for_function('backupInfo.files.some(x=>x.target==="local")')
    profile("Tredje testet")
    click("backup-list")
    p.set_input_files(
        "#restore-file",
        {
            "name": "demo.sqlite",
            "mimeType": "application/octet-stream",
            "buffer": path.read_bytes(),
        },
    )
    with p.expect_navigation():
        click("backup-restore")
    p.wait_for_selector(".hero")
    assert p.evaluate('db.profile==="Första testet"')
    click("go:4")
    p.wait_for_function(
        'backupInfo?.target==="local" && !backupInfo.enabled && backupInfo.keep===5'
    )
    click("logout")
    p.wait_for_url("**/login")
    p.fill("[name=password]", password)
    p.click("form button")
    p.wait_for_selector(".hero")
    assert not errors, errors
    browser.close()
    print(
        "Sökväg, inställningar, serverkopia, skyddskopia, filåterställning och lösenord OK"
    )
