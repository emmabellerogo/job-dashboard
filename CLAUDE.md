# CLAUDE.md

Project: Job Management Dashboard take-home. Read `intent.md` first; `assignment.pdf` is the source of truth.

## Rules

1. **Ask before adding anything beyond the assignment.** This covers extra libraries or services, stretch goals, extra features, and extra files not named in `intent.md` or `PLAN.md`. If unsure whether something is in scope, ask.
2. **`make test` must pass from a clean clone** with only `make`, `docker`, `docker compose` v2 and `bash` on the host. Never rely on host-installed node/python/playwright or a hand-made `.env`.
3. Use **Docker Hub images only** (the evaluator is only guaranteed Docker Hub access).
4. Work one stage at a time from `PLAN.md`. Do not start a feature stage until `make test` passes on the skeleton. After each stage: run `make test`, commit, push.
5. The user is new to Django, TypeScript and Playwright. Keep code simple and conventional, and explain each stage briefly.
6. Append each user prompt and what was produced (plus any AI mistake and its fix) to `PROMPTS.md`.
7. Develop on branch `claude/upbeat-goldberg-yyj2jj`. Do not open a pull request unless asked.
8. **After every stage, merge into `main` and push `main`** (the user approved this explicitly). `main` must always be the latest state where `make test` passes from a clean clone, so only merge a stage once `make test` has passed. Fast-forward when possible; never force-push `main`.

## Commands (all run from the repo root)

| Command | What it does |
| --- | --- |
| `make build` | Build the Docker images |
| `make up` | Start the whole stack (Postgres, Django, frontend) |
| `make test` | Build, start the stack, run the Playwright E2E tests, exit non-zero on failure |
| `make stop` | Stop the running containers |
| `make clean` | Remove containers, volumes and networks for a clean slate |

Only `make` targets are the supported interface. Run everything else (migrations, `manage.py`, `npm`) inside containers, e.g. through `docker compose run`.

## Architecture (planned; update as built)

- `backend/`: Django project with a single app, PostgreSQL via env vars set in `docker-compose.yml`.
- `frontend/`: Vite + React + TypeScript.
- `e2e/`: Playwright tests, run in a container on Docker Hub's `node` image.
- `docker-compose.yml`, `Makefile`, `README.md` at the root.

## Gotchas

- `make test` must wait for the database and app to be healthy (compose healthchecks), not use fixed sleeps.
- `make test` must propagate the test exit code and be repeatable run after run.
- Playwright's official image is on `mcr.microsoft.com`, not Docker Hub: install Playwright and Chromium on top of a Docker Hub `node` image instead.
