"""Optional local cosine index. No default embedding downloads."""

import hashlib
import json


def collection(path, vectors, model):
    import chromadb
    from chromadb.config import Settings

    chunks = {k: v for k, v in vectors.items() if "#" in k}
    identity = hashlib.sha256(json.dumps([model, chunks], sort_keys=True).encode()).hexdigest()
    db = chromadb.PersistentClient(path=str(path), settings=Settings(anonymized_telemetry=False))
    col = db.get_or_create_collection(
        "rb-" + identity, embedding_function=None, metadata={"hnsw:space": "cosine"}
    )
    if col.count() != len(chunks):
        col.upsert(ids=list(chunks), embeddings=list(chunks.values()))
    return col


def search(col, vector, k=3):
    return col.query(query_embeddings=[vector], n_results=k, include=["distances"])["ids"][0]
