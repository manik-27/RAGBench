.PHONY: run test lint

run:
	uvicorn ragbench.app:app --reload

test:
	pytest -q

lint:
	ruff check ragbench tests
