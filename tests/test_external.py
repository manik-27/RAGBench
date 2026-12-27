import json
import socket
from pathlib import Path
from unittest.mock import Mock

import pytest

from ragbench.external import JsonEndpoint, destination, evaluate_external
from scripts.fixture import measure


@pytest.mark.parametrize(
    "url",
    [
        "http://example.org",
        "https://example.org:8080",
        "https://user@example.org",
        "https://example.org/?key=value",
        "https://127.0.0.1",
        "https://[::1]",
        "https://169.254.169.254",
    ],
)
def test_reject_unsafe_targets(url):
    with pytest.raises(ValueError):
        destination(url)


def test_mixed_resolution(monkeypatch):
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *a, **kw: [(0, 0, 0, 0, (ip, 443)) for ip in ("8.8.8.8", "10.0.0.2")],
    )
    with pytest.raises(ValueError):
        destination("https://example.org/answer")


def test_transient_retry_and_redaction():
    connection = Mock()
    good = Mock(status=200)
    good.read.return_value = (
        b'{"case_id":"0","version":"1","answer":"brief reply","sources":["b","a"]}'
    )
    connection.getresponse.side_effect = [TimeoutError(), good]
    report = evaluate_external(
        JsonEndpoint(lambda: connection, "/answer"),
        [{"question": "private example", "refs": ["brief"], "source": "a"}],
    )
    assert report["mrr"] == 0.5 and report["pass_rate"] == 1
    assert report["cases"][0]["attempts"] == 2
    assert "private" not in json.dumps(report) and "brief" not in json.dumps(report)
    assert set(json.loads(connection.request.call_args.args[2])) == {
        "version",
        "case_id",
        "question",
        "top_k",
    }


@pytest.mark.parametrize(
    ("status", "body", "reason"),
    [
        (302, b"", "http_302"),
        (401, b"", "http_401"),
        (200, b"bad", "schema"),
        (200, b"x" * 131073, "oversize"),
        (200, b'{"version":"1","case_id":"other","answer":"","sources":[]}', "case_mismatch"),
    ],
)
def test_failures(status, body, reason):
    connection = Mock()
    response = connection.getresponse.return_value
    response.status = status
    response.read.return_value = body
    assert JsonEndpoint(lambda: connection, "/answer").ask("foo", "0", 3) == (None, reason, 1)


def test_real_loopback():
    report = measure()
    assert report["count"] == 160 and report["errors"] == 0
    assert (
        report["pass_rate"]
        == json.loads(Path("static/geo-report.json").read_text())["baseline"]["metrics"]["accuracy"]
    )


def test_opt_in_before_resolution(monkeypatch):
    import sys

    from ragbench.external import main

    resolve = Mock()
    monkeypatch.setattr(socket, "getaddrinfo", resolve)
    monkeypatch.setattr(sys, "argv", ["ragbench.external", "--dataset", "geo"])
    with pytest.raises(SystemExit):
        main()
    resolve.assert_not_called()


def test_timeout_is_not_a_correct_abstention():
    conn = Mock()
    conn.getresponse.side_effect = TimeoutError()
    report = evaluate_external(
        JsonEndpoint(lambda: conn, "/answer", retries=0),
        [{"question": "missing", "source": "a", "refs": []}],
    )
    assert report["cases"][0]["error"] == "timeout"
    assert report["pass_rate"] == 0 and report["answer_match"] is None
