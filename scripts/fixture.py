"""Launch a disposable local fixture with no external credentials or destinations."""

import http.client
import json
import subprocess
from pathlib import Path

from ragbench.external import JsonEndpoint, evaluate_external


def measure():
    cases = json.loads(Path("static/geo.json").read_text())["cases"]
    with subprocess.Popen(
        ["node", "scripts/fixture.mjs"], stdout=subprocess.PIPE, text=True
    ) as server:
        try:
            port = int(server.stdout.readline())
            adapter = JsonEndpoint(
                lambda: http.client.HTTPConnection("127.0.0.1", port, timeout=3), "/v1/answer"
            )
            return evaluate_external(adapter, [c for c in cases if c["split"] == "test"])
        finally:
            server.terminate()


if __name__ == "__main__":
    report = measure()
    assert not report["errors"]
    Path("static/fixture.json").write_text(json.dumps(report, indent=2))
    print({k: v for k, v in report.items() if k != "cases"})
