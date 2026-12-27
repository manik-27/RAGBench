"""Derive grounded geography questions from the pinned GeoNames country extract."""

import hashlib
import json
import sys
from pathlib import Path

snapshot = Path("datasets/geonames.json")
if len(sys.argv) > 1:
    raw = Path(sys.argv[1]).read_bytes()
    assert (
        hashlib.sha256(raw).hexdigest()
        == "79f8f59ea01cbb40438bf1856dd6c2ff201f03f8fc72d0530b2646aaf603ef04"
    )
    countries = []
    for line in raw.decode().splitlines():
        if not line or line.startswith("#"):
            continue
        fields = line.split("\t")
        row = [fields[i] for i in (0, 1, 4, 5, 9, 10, 16)]
        if all(row) and row[2] != row[3]:
            countries.append(row)
    countries.sort(key=lambda row: hashlib.sha256(row[0].encode()).digest())
    snapshot.write_text(json.dumps(countries[:60], indent=2, ensure_ascii=False))

docs, cases = [], []
for i, (code, iso, name, capital, domain, currency, gid) in enumerate(
    json.loads(snapshot.read_text())
):
    source = "geo-" + gid
    docs.append(
        {
            "id": source,
            "title": name,
            "url": f"https://www.geonames.org/{gid}/",
            "content": f"The capital of {name} is {capital}. {name} uses the currency code {currency}. The country domain of {name} is {domain}. {name} has the three-letter ISO code {iso} and the two-letter code {code}.",
        }
    )
    for kind, q, answer in [
        ("direct", f"What is the capital of {name}?", capital),
        ("paraphrase", f"Which currency code should a payment form use for {name}?", currency),
        (
            "join",
            f"What is the three-letter ISO code of the country whose capital is {capital}?",
            iso,
        ),
        ("missing", f"How many airports are there in {name}?", None),
    ]:
        cases.append(
            {
                "id": f"{source}-{kind}",
                "source": source,
                "question": q,
                "refs": [answer] if answer else [],
                "kind": kind,
                "split": "validation" if i % 3 == 0 else "test",
            }
        )
Path("static/geo.json").write_text(
    json.dumps({"docs": docs, "cases": cases}, indent=2, ensure_ascii=False)
)
