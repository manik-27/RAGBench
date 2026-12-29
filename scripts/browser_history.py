"""Brand round trips, optional inference and read-only archive safety."""

import json
import sys

from playwright.sync_api import expect, sync_playwright


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 840})
    page.set_default_timeout(50000)
    page.on("dialog", lambda d: d.accept())
    errors = []
    page.on("pageerror", errors.append)
    page.goto(sys.argv[1])
    loc = page.locator

    def click(key):
        loc("#" + key).click()

    def home():
        expect(loc("#brand")).to_be_enabled()
        loc("#brand").focus()
        page.keyboard.press("Enter")
        expect(loc("#own")).to_be_visible()
        click("backToTask")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")

    click("own")
    loc("#title").fill("Project atlas")
    loc("#body").fill("The company was founded in 1984 by Karen Brooks.")
    home()
    assert "Karen" in loc("#body").input_value()
    click("add")
    loc("#question").fill("Who founded the company?")
    loc("#ref").fill("Karen Brooks")
    home()
    click("case")
    click("t2")
    loc("#model").select_option(label="Context")
    loc("#neural").check()
    home()
    click("apply")
    click("runPrivate")
    expect(loc("#page")).to_contain_text("1 of 1 passed", timeout=150000)
    expect(loc("blockquote").first).to_have_text("Karen Brooks")
    home()
    assert not page.evaluate("localStorage.getItem('ragbench.savedPairs.v1')")
    click("saveRuns")
    expect(loc("#past0")).to_be_visible()
    with page.expect_download() as event:
        click("pairJSON")
    pair = event.value.path().read_bytes()
    assert json.loads(pair)["body"]["candidate"]["cfg"]["reader"] == "quantized"
    for i in [3, 4, 5, 6, 7, 8, 11, 13, 9, 0]:
        click("t" + str(i))
        if i == 9:
            loc("#scenario").wait_for()
        home()
        expect(loc("#t" + str(i))).to_have_attribute("aria-current", "page")
    assert page.evaluate("performance.getEntriesByType('navigation').length") == 1
    page.reload()
    click("pastLink")
    click("past0")
    expect(loc("#past")).to_contain_text("Karen Brooks")
    for key in ["fileBase", "fileNext"]:
        with page.expect_download() as event:
            click(key)
        assert json.loads(event.value.path().read_bytes())["config"]
    click("clearRuns")
    expect(loc("#savedRuns")).to_contain_text("No saved")
    loc("#historyFile").set_input_files(
        {"name": "pair.json", "mimeType": "application/json", "buffer": pair}
    )
    click("importRuns")
    expect(loc("#past")).to_contain_text("Karen Brooks")
    assert not page.evaluate("localStorage.getItem('ragbench.savedPairs.v1')")
    assert not errors
    page.close()
    print("Reader, brand, all tabs, history passed", width)


with sync_playwright() as p:
    expect.set_options(timeout=40000)
    browser = p.chromium.launch()
    for width in (375, 1280):
        exercise(browser, width)
    browser.close()
