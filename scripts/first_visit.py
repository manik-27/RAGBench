import json
import sys

from playwright.sync_api import expect, sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    expect.set_options(timeout=45000)
    for w in [375, 1280]:
        page = browser.new_page(viewport={"width": w, "height": 800})
        page.set_default_timeout(60000)
        errors = []
        page.on("pageerror", errors.append)
        page.on("dialog", lambda d: d.accept())
        # Simulate a stale, incompatible unversioned engine in a browser cache.
        page.route("**/engine.mjs", lambda route: route.abort())
        page.goto(sys.argv[1])
        loc = page.locator

        def click(id, loc=loc):
            loc("#" + id).click()

        def fill(id, text, loc=loc):
            loc("#" + id).fill(text)

        def fits(page=page):
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")

        click("own")
        fill("title", "college admission")
        fill("body", "the admission fees is 50k , last date to apply is 15th jan")
        click("add")
        fill("question", "what is last date to apply")
        click("case")
        expect(loc("#msg")).to_contain_text("expected answer")
        fill("ref", "1 March")
        click("case")
        expect(loc("#msg")).to_contain_text("expected answer")
        fill("ref", "15 January")
        click("case")
        click("runPrivate")
        expect(loc("h1")).to_have_text("Evaluation results", timeout=120000)
        expect(loc("blockquote").first).to_have_text("15th jan")
        expect(loc("#page")).to_contain_text("1 of 1 passed")
        fits()
        click("next4")
        assert loc("#a").input_value() != loc("#b").input_value()
        click("next1")
        click("edit0")
        expect(loc("#ref")).to_have_value("15 January")
        click("case")
        fill("question", "What is the admission fee?")
        fill("ref", "50000")
        click("case")
        fill("question", "What is the hostel fee?")
        click("none")
        click("case")
        click("runPrivate")
        expect(loc("#page")).to_contain_text("3 of 3 passed")
        click("next5")
        click("opt")
        expect(loc("tbody tr")).to_have_count(7)
        click("next6")
        expect(loc("section em")).to_have_count(9)
        click("next3")
        click("ask")
        expect(loc("#out blockquote")).to_have_text("15th jan")
        fill("q", "What about the fee?")
        click("ask")
        expect(loc("#out blockquote")).to_have_text("50k")
        click("next7")
        expect(loc("tbody tr")).to_have_count(2)
        click("next8")
        expect(loc("h1")).to_have_text("Release check")
        click("next1")
        loc("summary").last.click()
        with page.expect_download() as dl:
            click("backup")
        saved = json.loads(dl.value.path().read_text())
        assert len(saved["questions"]) == 3
        click("keep")
        page.reload()
        click("own")
        click("resume")
        expect(loc("#edit2")).to_be_visible()
        loc("summary").last.click()
        click("clear")
        expect(loc("#edit2")).to_have_count(0)
        assert not page.evaluate("localStorage.getItem('ragbench.private.v1')")
        loc("summary").last.click()
        loc("#saved").set_input_files(
            {
                "name": "restore.json",
                "mimeType": "application/json",
                "buffer": json.dumps(saved).encode(),
            }
        )
        click("restore")
        expect(loc("#edit2")).to_be_visible()
        fits()
        loc("summary").first.click()
        source = saved["docs"][0]["id"]
        for extension, body in [
            ("csv", "question,type,expected,source\nFee?,answer,50000," + source),
            (
                "json",
                json.dumps(
                    [{"question": "Dorm?", "source": source, "type": "none", "expected": ""}]
                ),
            ),
        ]:
            loc("#list").set_input_files(
                {"name": "file." + extension, "mimeType": "text/plain", "buffer": body.encode()}
            )
            click("bulk")
            expect(loc("#msg")).to_contain_text("1 question added")
            loc("summary").first.click()
        expect(loc("#edit4")).to_be_visible()
        click("t10")
        click("tour")
        expect(loc("#reveal")).to_be_visible()
        assert not errors
        page.close()
        print("Private first visit passed", w)
    browser.close()
