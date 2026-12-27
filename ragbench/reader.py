"""Optional CPU span reader. No remote inference, generation, or tools."""

from functools import lru_cache


@lru_cache(maxsize=1)
def load(path):
    from transformers import AutoModelForQuestionAnswering, AutoTokenizer

    return (
        AutoTokenizer.from_pretrained(path, local_files_only=True),
        AutoModelForQuestionAnswering.from_pretrained(
            path, local_files_only=True, use_safetensors=True
        ).eval(),
    )


def predict(path, question, text):
    import torch

    tokenizer, model = load(path)
    batch = tokenizer(
        question,
        text,
        truncation="only_second",
        max_length=512,
        return_offsets_mapping=True,
        return_tensors="pt",
    )
    positions = [i for i, v in enumerate(batch.sequence_ids()) if v == 1]
    offsets = batch.pop("offset_mapping")[0].tolist()
    with torch.inference_mode():
        out = model(**batch)
    a, b = out.start_logits[0].tolist(), out.end_logits[0].tolist()
    if not positions:
        return "", -1e6
    score, i, j = max(
        (a[i] + b[j], i, j) for i in positions for j in range(i, min(i + 30, positions[-1] + 1))
    )
    return text[offsets[i][0] : offsets[j][1]].strip(), score - a[0] - b[0]
