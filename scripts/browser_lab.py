import sys

from playwright.sync_api import expect, sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    expect.set_options(timeout=30000)
    for width in [375, 1280]:
        page = browser.new_page(viewport={"width": width, "height": 850})
        errors = []
        page.on("pageerror", errors.append)
        page.goto(sys.argv[1])
        loc = page.locator
        loc("#openLab").click()
        expect(loc("#scenario")).to_have_value("0")
        loc("#scenario").select_option("11")
        expect(loc("#trace")).to_contain_text("12.5*4")
        loc("#remember").check()
        page.reload()
        loc("#t9").click()
        expect(loc("#scenario")).to_have_value("11")
        loc("#forget").click()
        expect(loc("#remember")).not_to_be_checked()
        expect(loc("#rank")).to_contain_text("180/235")
        loc("#difference").select_option("1")
        expect(loc("#proposal")).to_contain_text("Reference")
        loc("#study").select_option("1")
        expect(loc("#rank")).to_contain_text("135/160")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert not errors
        page.close()
        print("Agent Lab passed", width)
    browser.close()
