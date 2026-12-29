"""Real CORS requests to a loopback TLS service. No remote DNS or shared keys."""

import base64
import hashlib
import json
import ssl
import subprocess
import sys
import tempfile
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

posts = []
host = "qa.ragbench.test"
origin = sys.argv[1].rstrip("/")


class Endpoint(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status):
        self.send_response(status)
        if self.path != "/cors":
            self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "POST")
        self.send_header("Access-Control-Allow-Headers", "content-type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Type", "application/json")
        self.end_headers()

    def do_OPTIONS(self):
        self.reply(204)

    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        posts.append(self.path)
        assert self.headers["Origin"] == origin
        assert not any(self.headers.get(k) for k in ("Cookie", "Authorization", "Referer"))
        assert payload == {
            "version": "1",
            "question": "What is the capital of Romania?",
            "case_id": "0",
            "top_k": 3,
        }
        if self.path == "/slow":
            time.sleep(14)
            return
        if self.path == "/failure":
            self.reply(503)
            return
        self.reply(200)
        response = {
            "version": "1",
            "answer": "Bucharest",
            "case_id": "0",
            "sources": ["geo-798549"],
        }
        if self.path == "/invalid":
            response["sources"] = 3
        self.wfile.write(json.dumps(response).encode())


with (
    tempfile.TemporaryDirectory() as folder,
    ThreadingHTTPServer(("127.0.0.1", 0), Endpoint) as server,
    sync_playwright() as p,
):
    key, cert = [Path(folder) / n for n in ("test.key", "test.crt")]
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-days",
            "1",
            "-subj",
            "/CN=" + host,
            "-addext",
            "subjectAltName=DNS:" + host,
            "-keyout",
            key,
            "-out",
            cert,
        ],
        check=True,
        stderr=subprocess.DEVNULL,
    )
    pub = subprocess.check_output(["openssl", "x509", "-in", cert, "-pubkey", "-noout"])
    der = subprocess.check_output(["openssl", "pkey", "-pubin", "-outform", "der"], input=pub)
    pin = base64.b64encode(hashlib.sha256(der).digest()).decode()
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert, key)
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    Thread(target=server.serve_forever, daemon=True).start()
    browser = p.chromium.launch(
        args=[
            f"--host-resolver-rules=MAP {host}:443 127.0.0.1:{server.server_port}",
            "--ignore-certificate-errors-spki-list=" + pin,
        ]
    )
    page = browser.new_page()
    page.context.grant_permissions(["local-network-access"], origin=origin)
    page.goto(origin)
    page.click("#api")
    page.fill("#url", f"https://{host}/ok")
    page.click("#transmit")
    expect(page.locator("#msg")).to_contain_text("permission")
    assert not posts
    for route, expected in [
        ("ok", "Pass"),
        ("invalid", "Expected"),
        ("failure", "503"),
        ("cors", "CORS"),
        ("slow", "timed out"),
    ]:
        page.check("#consent")
        page.fill("#url", f"https://{host}/" + route)
        assert not page.is_checked("#consent")
        page.check("#consent")
        page.click("#transmit")
        expect(page.locator("#response" if route == "ok" else "#msg")).to_contain_text(
            expected, timeout=18000
        )
        assert not page.is_checked("#consent")
    assert posts == ["/ok", "/invalid", "/failure", "/slow"]
    print("TLS CORS, consent, request fields, schema, 503, preflight rejection and timeout passed")
    browser.close()
    server.shutdown()
