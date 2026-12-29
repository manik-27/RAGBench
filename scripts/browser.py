"""Run against a local server or the public static deployment."""

import sys

from playwright.sync_api import expect, sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.set_default_timeout(120000)
    errors = []
    page.on("pageerror", errors.append)
    page.goto(sys.argv[1])

    def click(name):
        page.get_by_role("button", name=name, exact=True).click()

    click("Benchmarks")
    click("Run comparison")
    page.locator("#decision").filter(has_text="regression").wait_for()
    print(page.locator("#decision").inner_text())
    page.locator("details summary").first.click()
    assert "Reference" in page.locator("details").first.inner_text()
    click("Benchmarks")
    page.get_by_text("Evaluate an external API", exact=True).click()
    assert "Recorded loopback" in page.locator("body").inner_text()
    click("Use GeoNames")
    page.get_by_text("Use SQuAD", exact=True).wait_for()
    click("Run comparison")
    page.locator("#decision").filter(has_text="regression").wait_for()
    assert page.locator("details > summary").count() >= 160
    print("GeoNames and recorded local API report passed")
    click("Optimize")
    click("Run seven trials")
    expect(page.locator("tbody tr")).to_have_count(7)
    click("Safety")
    assert page.locator("section em").all_text_contents() == ["Pass"] * 9
    click("Sources")
    page.locator("#title").fill("Browser fixture")
    page.locator("#body").fill("Holiday approvals require a signed letter.")
    click("Index privately")
    page.get_by_text("Indexed Browser fixture", exact=True).wait_for()
    page.locator("#file").set_input_files("tests/guide.pdf")
    page.locator("#title").fill("Coastal fixture")
    click("Index privately")
    page.get_by_text("Indexed Coastal fixture", exact=True).wait_for()
    click("Test")
    page.locator("#q").fill("What do holiday approvals require?")
    click("Retrieve evidence")
    page.locator("#out blockquote").wait_for()
    assert "signed letter" in page.locator("blockquote").inner_text()
    assert "Browser MiniLM" in page.locator("#out em").text_content()
    click("Monitor")
    assert page.locator("tbody tr").count() == 1
    fresh = browser.new_page(viewport={"width": 375, "height": 780})
    fresh.goto(sys.argv[1])
    fresh.locator("#own").click()
    assert "Browser fixture" not in fresh.locator("body").inner_text()
    assert fresh.evaluate("document.documentElement.scrollWidth<=innerWidth")
    print(
        "Comparison, evidence, optimizer, safety, private indexing, query, monitoring, mobile isolation passed"
    )
    fresh.locator("#t0").click()
    fresh.route("**/ml/**", lambda route: route.abort())
    fresh.get_by_role("button", name="Test", exact=True).click()
    fresh.locator("#q").fill("An uncached question about geography?")
    fresh.locator("#ask").click()
    fresh.locator("#out em").wait_for()
    assert "Context fallback" in fresh.locator("#out em").text_content()
    print("Runtime MiniLM and blocked-model fallback verified")
    assert not errors, f"{len(errors)} page errors"
    browser.close()
