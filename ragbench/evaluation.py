from __future__ import annotations

import re
from statistics import fmean

from .models import CaseResult, Dataset, EvaluationReport
from .pipeline import cosine, embed, run_query, tokens
from .store import Store


def _coverage(answer: str, contexts: list[str]) -> float:
    claims = [sentence for sentence in re.split(r"(?<=[.!?])\s+", answer) if sentence.strip()]
    if not claims:
        return 0.0
    context_terms = set(tokens(" ".join(contexts)))
    return round(fmean(len(set(tokens(claim)) & context_terms) / max(1, len(set(tokens(claim)))) for claim in claims), 3)


def evaluate(dataset: Dataset, store: Store) -> EvaluationReport:
    results: list[CaseResult] = []
    for case in dataset.cases:
        answer, contexts, latency, usage = run_query(case.question, store.chunks, top_k=4)
        titles = {context.document_title for context in contexts}
        retrieval = (len(titles & set(case.expected_document_titles)) /
                     len(case.expected_document_titles)) if case.expected_document_titles else fmean(
                         [context.score for context in contexts] or [0.0])
        relevance_target = case.reference_answer or case.question
        relevance = max(0.0, cosine(embed(answer), embed(relevance_target)))
        results.append(CaseResult(case_id=case.id, question=case.question, answer=answer,
                                  retrieval_relevance=round(retrieval, 3),
                                  faithfulness=_coverage(answer, [c.content for c in contexts]),
                                  answer_relevance=round(relevance, 3), latency_ms=latency,
                                  total_tokens=usage["total_tokens"]))
    summary = {
        "retrieval_relevance": round(fmean([item.retrieval_relevance for item in results]), 3),
        "faithfulness": round(fmean([item.faithfulness for item in results]), 3),
        "answer_relevance": round(fmean([item.answer_relevance for item in results]), 3),
        "latency_ms": round(fmean([item.latency_ms for item in results]), 2),
        "total_tokens": round(fmean([item.total_tokens for item in results]), 1),
    }
    return EvaluationReport(dataset_id=dataset.id, dataset_name=dataset.name, cases=results, summary=summary)
