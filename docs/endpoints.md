# Evaluating another RAG service

The public workbench displays a [recorded HTTP run](../static/fixture.json). No visitor can configure a destination or transmit a query through the shared site. External evaluation is a local CLI operation. It only accepts the two checked-in public suites.

## Run a real endpoint locally

From the checkout with Node 22+ and the Python package installed, run `python -m scripts.fixture`. This starts the [sample Node service](../scripts/fixture.mjs) on a disposable loopback port, sends 160 GeoNames test requests through the JSON adapter, writes the measured report and shuts the service down. The service indexes only the passage text and identifiers and runs BM25 plus sentence reranking. It has no access to the reference answers through the search call. This fixture is separate from the public HTTPS adapter and ignores all destination and credential settings.

## Connect an operator-controlled HTTPS endpoint

Index the docs array from [geo.json](../static/geo.json) or [suite.json](../static/suite.json) in your service. Keep the document id as the returned source ID. Only send test data where authorized. Configure the full HTTPS answer route in RAGBENCH_TARGET_URL in the local process environment. If required, supply RAGBENCH_TARGET_KEY through the process secret manager. No key is needed for a public service. Do not put keys in the URL or command arguments.

Example with a reserved hostname to replace with your own read-only endpoint:

```sh
RAGBENCH_TARGET_URL=https://rag.example.org/v1/answer python -m ragbench.external --dataset geo --limit 5 --consent-send-questions
```

The consent flag authorizes sending the selected public questions, an ordinal identifier, schema version and K to the configured destination. Without it the command stops before target resolution. The default is five test questions at K=3. Requests are sequential and may be repeated after a transient failure. Use an idempotent endpoint.

Example request for a record in this dataset:

```json
{"version":"1","case_id":"0","question":"What is the capital of Romania?","top_k":3}
```

Expected HTTP 200 JSON shape:

```json
{"version":"1","case_id":"0","answer":"Bucharest","sources":["geo-798549"]}
```

Return ranked passage IDs and echo the case ID. An empty answer means abstention. No extra fields are accepted. Extend the Python Adapter protocol for another provider's wire format. Keep the same destination restrictions and avoid storing or logging response bodies.

## Boundaries and scores

The CLI requires HTTPS on port 443, rejects embedded credentials and query strings, checks all resolved addresses for public routing, pins the connection to the validated address with hostname verification and never follows redirects. Avoid relying solely on application checks for egress control. It accepts at most 128 KiB of response data. RAGBENCH_TARGET_TIMEOUT sets the per-socket timeout (0.1–30 seconds, default 8), not a total run deadline. RAGBENCH_TARGET_RETRIES allows zero to two retries (default one) for timeouts, connection failures, 429, 502, 503 or 504.

Reports retain case ordinals, attempt counts, elapsed time, ranks, boolean checks and error categories. They exclude URLs, credentials, questions and response text. Successful responses contribute to normalized reference containment or abstention accuracy. Recall and reciprocal rank only include successful answerable cases. The end-to-end pass rate counts transport errors as failures and requires the expected source within K for answerable cases. This checks returned retrieval IDs, not whether an answer entails the retrieved evidence. The CLI exits nonzero on transport or schema errors. No independent external provider is required or claimed as tested.
