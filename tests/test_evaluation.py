from ragbench.evaluation import retrieval_at_k


def test_rank_metrics_are_calculated_from_known_relevance():
    metrics = retrieval_at_k(["a", "b", "c"], {"b", "c"}, 3)
    assert metrics == {"recall@3": 1.0, "precision@3": 0.667, "mrr@3": 0.5, "ndcg@3": 0.693}


def test_rank_metrics_are_omitted_without_ground_truth():
    assert retrieval_at_k(["a"], set(), 4) == {}
