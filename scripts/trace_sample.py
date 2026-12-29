"""Send a synthetic probe only. Never accept a trace or arbitrary payload."""

import os

if __name__ == "__main__" and os.getenv("RAGBENCH_SHARE_SYNTHETIC") == "yes":
    from langsmith import Client

    from ragbench.agent import Lab

    result = Lab(":memory:").ask("sample", "calculate 2+2")
    Client(api_url="https://api.smith.langchain.com", auto_batch_tracing=False).create_run(
        name="RAGBench synthetic calculator",
        run_type="chain",
        inputs={"fixture": "arithmetic"},
        outputs={"pass": result["answer"] == "4", "ms": result["total_ms"]},
    )
