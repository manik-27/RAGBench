"""Explicit opt-ins. Only fixed public topics can cross the network."""

import csv
import http.client
import json
import re
from datetime import UTC, datetime
from urllib.parse import urlencode


def lookup(tool, topic):
    if topic not in {"Japan", "India", "Canada"}:
        raise ValueError("unsupported topic")
    host = {"web": "en.wikivoyage.org", "wikipedia": "en.wikipedia.org"}[tool]
    query = urlencode(
        {
            "action": "query",
            "generator": "search",
            "gsrsearch": topic,
            "gsrlimit": 1,
            "prop": "info",
            "format": "json",
        }
    )
    client = http.client.HTTPSConnection(host, timeout=6)
    try:
        client.request(
            "GET",
            "/w/api.php?" + query,
            headers={"User-Agent": "RAGBench/1.0 (https://github.com/manik-27/RAGBench)"},
        )
        result = client.getresponse()
        if result.status != 200:
            raise ValueError("unavailable")
        pages = json.loads(result.read(65536))["query"]["pages"]
        page = next(iter(pages.values()))
        if not re.fullmatch(r"[A-Za-z ]{1,60}", page["title"]) or topic not in page["title"]:
            raise ValueError("untrusted")
        return (
            page["title"],
            "https://" + host + "/?curid=" + str(int(page["pageid"])),
            datetime.now(UTC).isoformat(),
        )
    finally:
        client.close()


def quotes(path):
    with open(path, newline="") as f:
        return {r["symbol"]: [r["price"], r["timestamp"]] for r in csv.DictReader(f)}
