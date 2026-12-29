"""Exercise the public site from a fresh, signed-out browser context."""

import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 375, "height": 812}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", errors.append)
    page.set_default_timeout(20000)
    page.goto(sys.argv[1])
    loc = page.locator

    def enter(selector):
        loc(selector).focus()
        page.keyboard.press("Enter")

    enter("#t0")
    expect(loc("#tour")).to_have_text("Start guide")
    fits(page)
    enter("#skip")
    page.reload()
    enter("#t0")
    expect(loc("#tour")).to_have_text("Replay guide")
    enter("#stage1")
    expect(loc("#preview")).to_contain_text("#0")
    enter("#tour")
    expect(loc("#reveal")).to_be_focused()
    page.keyboard.press("Enter")
    current = loc("[data-outcome][open]")
    expect(current.locator(":scope > summary")).to_be_focused()
    expect(current.locator("[data-cited][open]")).to_have_count(2)
    answers = current.locator("blockquote").all_text_contents()
    assert len(answers) == 2 and answers[0] != answers[1]
    for text, passage in zip(answers, current.locator("[data-cited] p").all_text_contents()):
        assert text in passage
    fits(page)
    with page.expect_download() as download:
        enter("#finish")
    report = json.loads(Path(download.value.path()).read_text())
    assert len(report["a"]["results"]) == len(report["b"]["results"]) == 235
    assert any(
        [a["answer"], b["answer"]] == answers
        for a, b in zip(report["a"]["results"], report["b"]["results"])
    )
    expect(loc(".finish")).to_contain_text("Guide complete")
    expect(loc("#plot")).to_contain_text("187/188")
    expect(loc("#plot")).to_contain_text("139/235")
    page.get_by_role("button", name="Explain MRR").focus()
    expect(loc("#tipMRR")).to_be_visible()
    page.keyboard.press("Escape")
    expect(loc("#tipMRR")).to_be_hidden()
    enter("#view1")
    expect(loc("#plot")).to_contain_text("Search only")
    expect(loc("#plot")).to_contain_text("95th percentile")
    enter("#view2")
    enter("#group0")
    expect(loc("[data-outcome]:visible")).to_have_count(1)
    enter("#reset")
    expect(loc("[data-outcome]:visible")).to_have_count(235)
    expect(loc("[data-outcome][open]")).to_have_count(0)
    fits(page)
    print("Mobile guide, skip, replay, cited change, JSON, keyboard charts and reset passed")
    page.set_viewport_size({"width": 768, "height": 1024})
    enter("#t0")
    enter("#domain")
    expect(loc("#domain")).to_have_text("Use SQuAD")
    fits(page)
    enter("#both")
    expect(loc("#plot")).to_contain_text("120/120")
    expect(loc("#plot")).to_contain_text("73/160")
    enter("#view2")
    enter("#group0")
    expect(loc("#subset")).to_contain_text("0 cases")
    fits(page)
    enter("#t2")
    loc("#mode").select_option(label="bm25")
    loc("#size").fill("80")
    enter("#apply")
    expect(loc("#stage2")).to_contain_text("Skipped")
    enter("#stage1")
    expect(loc("#explain")).to_contain_text("80 words")
    enter("#tour")
    enter("#exitGuide")
    expect(loc("#guide")).to_have_count(0)
    enter("#t0")
    expect(loc("#stage2")).to_contain_text("Skipped")
    expect(loc("#domain")).to_have_text("Use SQuAD")
    print("Tablet, GeoNames denominators, empty regression group and settings preservation passed")
    page.route("**/suite.json", lambda route: route.abort())
    page.reload()
    enter("#t0")
    expect(loc("#retry")).to_be_visible()
    page.unroute("**/suite.json")
    enter("#retry")
    expect(loc("#own")).to_be_visible(timeout=20000)
    assert not errors, f"{len(errors)} browser errors"
    print("Failed startup and retry passed")
    browser.close()
