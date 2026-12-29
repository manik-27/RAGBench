"""Cross-origin browser check against a disposable real HTTP service."""

import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright

received = []


class Answer(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def headers_for_browser(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", sys.argv[1].rstrip("/"))
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "POST")
        self.send_header("Content-Type", "application/json")
        self.end_headers()

    def do_OPTIONS(self):
        self.headers_for_browser()

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        received.append((data, self.headers.get("Cookie"), self.headers.get("Authorization")))
        self.headers_for_browser()
        answer = {"What is the capital of Romania?": "Bucharest"}.get(data["question"], "")
        self.wfile.write(
            json.dumps(
                {
                    "version": "1",
                    "case_id": data["case_id"],
                    "answer": answer,
                    "sources": ["geo-798549"],
                }
            ).encode()
        )


with HTTPServer(("127.0.0.1", 0), Answer) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = p.chromium.launch()
    page = browser.new_page()
    page.goto(sys.argv[1])
    page.click("#api")
    page.fill("#url", f"http://127.0.0.1:{server.server_port}/v1/answer")
    page.click("#transmit")
    expect(page.locator("#msg")).to_contain_text("permission")
    assert not received
    page.check("#consent")
    page.click("#transmit")
    expect(page.locator("#response")).to_contain_text("Pass")
    assert received == [
        (
            {
                "version": "1",
                "question": "What is the capital of Romania?",
                "case_id": "0",
                "top_k": 3,
            },
            None,
            None,
        )
    ]
    assert not page.is_checked("#consent")
    browser.close()
    server.shutdown()
    print("Cross-origin loopback and single-use consent passed")
