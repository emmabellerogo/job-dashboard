# intent.md

Source of truth: `assignment.pdf` (Rescale full-stack take-home, ~4 hours). This file restates it as requirements, evaluation and constraints. If this file and the PDF disagree, the PDF wins.

## Goal

A "Job Management Dashboard": view, create, update the status of, and delete computational jobs. Django + PostgreSQL backend, React + TypeScript frontend, Playwright E2E tests, everything run through Docker and Make.

## Hard gate (read this first)

> After cloning, the evaluator enters the top-level directory and runs `make test`. If this fails, evaluation stops.

- `make test` must pass from a **clean clone** with only these installed on the host: `make`, `docker`, `docker compose` v2, `bash`.
- The host can reach **Docker Hub** and nothing else is guaranteed. Use Docker Hub images only (not `mcr.microsoft.com`, `ghcr.io`, etc.).
- Nothing may be installed on the host (no node, python, npm, playwright, psql). No `.env` file to create by hand. No pre-built artifacts committed.
- It must be repeatable: running it twice in a row passes both times.
- It must exit non-zero when a test fails, and zero when all pass.

## Requirements

### Backend (Django + PostgreSQL)
- One Django project with a **single app**.
- `Job`: `id` (auto), `name` (string), `created_at` (auto on create), `updated_at` (auto on every save).
- `JobStatus`: `id` (auto), `job` (FK to Job), `status_type` (choices, at least 4, e.g. PENDING, RUNNING, COMPLETED, FAILED), `timestamp` (when recorded).
- API:
  - `GET /api/jobs/`: list jobs, each with its **current** status (the latest `JobStatus`).
  - `POST /api/jobs/`: create a job and automatically create an initial PENDING `JobStatus`.
  - `PATCH /api/jobs/<id>/`: create a **new** `JobStatus` with the given `status_type` (history is kept, not overwritten).
  - `DELETE /api/jobs/<id>/`: delete the job and all its `JobStatus` rows.
- Connect to PostgreSQL.

### Frontend (React + TypeScript)
- React app (Vite or CRA).
- List all jobs: name and current status.
- Form to create a job by name, with client-side validation (name cannot be empty).
- Per job: a way to set any status (dropdown, buttons or modal); this creates a new `JobStatus` on the backend.
- Per job: a delete button.
- Basic error handling for API calls (simple visible message when fetch/update fails).
- UI updates dynamically after create, update and delete.
- Presentable styling (method of choice).

### Testing
- At least one Playwright E2E test of a critical flow: create a job and see it with the initial status, and/or change a status and see the change.

### Deployment and setup
- Dockerfile for the backend and for the frontend (or one backend Dockerfile plus instructions for serving the React build).
- `docker-compose.yml` orchestrating backend, PostgreSQL and frontend, one command to run everything.
- `Makefile` with: `make build`, `make up`, `make test` (runs the Playwright E2E tests), `make stop`, `make clean` (removes volumes/networks for a clean slate).

### Performance (README)
- Assume millions of jobs. Explain how to fetch and display that efficiently in the frontend, and describe the considerations or optimizations made. Goes in `README.md`.

### Deliverables
- Link to a Git repo with: all source, both Dockerfiles, `docker-compose.yml`, `Makefile`, and a `README.md` covering setup/build/run/test via Make, **time spent**, and a **prompt engineering write-up** (prompts used, how they were refined, what the AI got wrong and how it was fixed).

### Stretch goals (optional, only after the core works, and only with approval)
Status history view; filtering/sorting; job details page with its own URL; frontend unit tests (React Testing Library); backend unit tests.

## Evaluation criteria (in order)

1. **Gate:** `make test` passes from a clean clone (see above).
2. **Correctness:** all core requirements work.
3. **Code quality:** readability, maintainability, modularity, error handling, TypeScript type safety.
4. **Testing:** E2E tests well written, reliable (no flaky sleeps), covering critical functionality.
5. **Setup and deployment:** how easy it is to run via Make and Docker.
6. **Problem solving:** visible in code structure and README.
7. **Attention to detail:** small professional touches.

## Constraints

- Stack is fixed: Django, PostgreSQL, React, TypeScript, Playwright, Docker, Docker Compose v2, Make, bash.
- Host assumptions are only those listed in the hard gate.
- Keep scope to the assignment. Anything beyond it (extra libraries, stretch goals, extra features or files) needs the user's approval first.
- The user is new to Django, TypeScript and Playwright: keep code simple and conventional, and explain each stage briefly.
- Work in small stages. Each stage ends with `make test` passing, then a commit and a push.
- Log prompts and outputs in `PROMPTS.md` as work proceeds, including AI mistakes and fixes.
