SHELL := /bin/bash
COMPOSE := docker compose
TEST_PROJECT := jobdash-test

.PHONY: build up test stop clean

build: ## Build the Docker images
	$(COMPOSE) --profile test build

up: ## Start the whole stack, then open http://localhost:3000
	$(COMPOSE) -f docker-compose.yml -f docker-compose.ports.yml up -d --build --wait
	@echo "App running at http://localhost:3000"

# Runs in its own compose project with no host ports, so it never clashes with
# a running `make up` stack. Always tears down afterwards and returns the E2E
# exit code, so it is repeatable and CI-friendly.
test: ## Build, run the backend unit tests, then the Playwright E2E tests
	@set -uo pipefail; \
	C="$(COMPOSE) -p $(TEST_PROJECT) --profile test"; \
	trap '$$C down -v --remove-orphans >/dev/null 2>&1' EXIT; \
	$$C down -v --remove-orphans >/dev/null 2>&1; \
	$$C build || exit 1; \
	$$C run --rm -T backend python manage.py test --noinput || { echo "Backend tests failed"; exit 1; }; \
	$$C up -d --wait frontend || { $$C logs; exit 1; }; \
	$$C run --rm -T e2e; rc=$$?; \
	if [ $$rc -ne 0 ]; then $$C logs backend frontend db; fi; \
	exit $$rc

stop: ## Stop the running containers
	$(COMPOSE) stop

clean: ## Remove containers, volumes and networks
	$(COMPOSE) --profile test down -v --remove-orphans
	$(COMPOSE) -p $(TEST_PROJECT) --profile test down -v --remove-orphans
