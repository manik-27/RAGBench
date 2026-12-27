import json
import sys
from pathlib import Path

from sentence_transformers import SentenceTransformer

geo = sys.argv[2:] == ["geo"]
suite = json.loads(Path("static/geo.json" if geo else "static/suite.json").read_text())
texts = {}
for doc in suite["docs"]:
    words = doc["content"].split()
    for i in range(0, len(words), 96):
        texts[doc["id"] + "#" + str(i)] = " ".join(words[i : i + 120])
        if i + 120 >= len(words):
            break
texts.update({c["id"]: c["question"] for c in suite["cases"]})
model = SentenceTransformer(sys.argv[1], device="cpu")
vectors = model.encode(list(texts.values()), normalize_embeddings=True, show_progress_bar=False)
Path("static/geo-vectors.json" if geo else "static/vectors.json").write_text(
    json.dumps(
        {k: [round(float(x), 5) for x in v] for k, v in zip(texts, vectors, strict=True)},
        separators=(",", ":"),
    )
)
print(vectors.shape)
