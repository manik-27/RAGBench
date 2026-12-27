"""Build the review set directly from Stanford's dev-v2.0.json."""

import hashlib
import json
import sys
from pathlib import Path

raw = Path(sys.argv[1]).read_bytes()
docs, cases = [], []
for article in json.loads(raw)["data"]:
    for i, p in enumerate(article["paragraphs"]):
        yes = [q for q in p["qas"] if not q["is_impossible"]]
        no = [q for q in p["qas"] if q["is_impossible"]]
        if len(yes) < 4 or not no or len(p["context"].split()) > 230:
            continue
        key = f"{article['title']}-{i}"
        docs.append(
            {"id": key, "title": article["title"].replace("_", " "), "content": p["context"]}
        )
        for q in yes[:4] + no[:1]:
            for a in q["answers"]:
                start = a["answer_start"]
                assert p["context"][start : start + len(a["text"])] == a["text"]
            cases.append(
                {
                    "id": q["id"],
                    "question": q["question"],
                    "refs": list(dict.fromkeys(a["text"] for a in q["answers"])),
                    "source": key,
                    "split": "validation" if len(docs) % 3 == 0 else "test",
                }
            )
        if sum(d["title"] == docs[-1]["title"] for d in docs) >= 2:
            break
assert len(cases) >= 200
print(len(docs), len(cases), hashlib.sha256(raw).hexdigest())
Path("static/suite.json").write_text(
    json.dumps({"docs": docs, "cases": cases}, ensure_ascii=False, indent=1)
)
