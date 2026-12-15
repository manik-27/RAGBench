from __future__ import annotations

import math
import re
from statistics import fmean

from .models import CaseResult, Dataset, EvaluationReport
from .pipeline import cosine, run_query
from .providers import EmbeddingProvider, GenerationProvider, tokens
from .store import Store


def retrieval_at_k(retrieved_ids: list[str], relevant_ids: set[str], k: int) -> dict[str, float]:
    if not relevant_ids:
        return {}
    hits = [index for index, item_id in enumerate(retrieved_ids[:k], start=1) if item_id in relevant_ids]
    dcg = sum(1 / math.log2(position + 1) for position in hits)
    ideal = sum(1 / math.log2(position + 1) for position in range(1, min(len(relevant_ids), k) + 1))
    return {f"recall@{k}": round(len(hits) / len(relevant_ids), 3),
            f"precision@{k}": round(len(hits) / k, 3),
            f"mrr@{k}": round(1 / hits[0] if hits else 0.0, 3),
            f"ndcg@{k}": round(dcg / ideal if ideal else 0.0, 3)}


def faithfulness_heuristic(answer: str, contexts: list[str]) -> float:
    """Claim-token support ratio; clearly a heuristic, not an LLM-judge score."""
    claims = [sentence for sentence in re.split(r"(?<=[.!?])\s+", answer) if sentence.strip()]
    if not claims:
        return 0.0
    context_terms = set(tokens(" ".join(contexts)))
    return round(fmean(len(set(tokens(claim)) & context_terms) / max(1, len(set(tokens(claim)))) for claim in claims), 3)


def evaluate(dataset: Dataset, store: Store, embedder: EmbeddingProvider,
             generator: GenerationProvider, top_k: int = 4) -> EvaluationReport:
    results: list[CaseResult] = []
    for case in dataset.cases:
        answer, contexts, latency, usage = run_query(case.question, store.chunks, top_k, embedder, generator)
        relevant = set(case.expected_chunk_ids) or {chunk.id for chunk in store.chunks if chunk.document_title in set(case.expected_document_titles)}
        retrieval_metrics = retrieval_at_k([context.chunk_id for context in contexts], relevant, top_k)
        retrieval = retrieval_metrics.get(f"recall@{top_k}", 0.0)
        if case.reference_answer:
            answer_embedding, reference_embedding = embedder.embed([answer, case.reference_answer])
            relevance = max(0.0, cosine(answer_embedding, reference_embedding))
        else:
            relevance = 0.0
        results.append(CaseResult(case_id=case.id, question=case.question, answer=answer,
                                  retrieval_relevance=round(retrieval, 3),
                                  faithfulness=faithfulness_heuristic(answer, [c.content for c in contexts]),
                                  answer_relevance=round(relevance, 3), latency_ms=latency,
                                  total_tokens=usage["total_tokens"], retrieval_metrics=retrieval_metrics,
                                  metric_kind="heuristic"))
    summary_keys = {key for result in results for key in result.retrieval_metrics}
    summary = {key: round(fmean([result.retrieval_metrics[key] for result in results if key in result.retrieval_metrics]), 3)
               for key in sorted(summary_keys)}
    summary.update({
        "retrieval_relevance": round(fmean([item.retrieval_relevance for item in results]), 3),
        "faithfulness_heuristic": round(fmean([item.faithfulness for item in results]), 3),
        "answer_relevance_heuristic": round(fmean([item.answer_relevance for item in results]), 3),
        "latency_ms": round(fmean([item.latency_ms for item in results]), 2),
        "total_tokens": round(fmean([item.total_tokens for item in results]), 1),
    })
    return EvaluationReport(dataset_id=dataset.id, dataset_name=dataset.name, cases=results, summary=summary,
                            methodology="heuristic retrieval metrics + lexical/embedding heuristic answer metrics")
