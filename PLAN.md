# PLAN.md: staged build plan

Status: Stages 0 to 6 are done and merged (Stage 5 used keyset pagination as approved; see PROMPTS.md). Stage 7 (stretch goals): done so far are backend unit tests and the status history view; filtering and sorting, a details page and frontend unit tests are not started and not approved.

Rule for every stage: `make test` passes, then commit, then push. Stage 1 must pass before any feature work.

## Approved decisions
Plan approved with changes: use DRF (Stage 2); serve the built frontend with nginx, not the Vite dev server; E2E tests run inside the Docker network; add `.gitignore`; no stretch goals for now; one stage at a time. E2E image: Docker Hub `node` plus Playwright's Chromium (see PROMPTS.md entry 3 for the trade-offs).

## Stage 0: Planning docs (done)
`intent.md`, `CLAUDE.md`, `PLAN.md`, `PROMPTS.md`. No code.

## Stage 1: Docker skeleton (`make test` passes with zero features)
- **Build:** `Makefile` with the five targets; `docker-compose.yml` with PostgreSQL (healthcheck), a bare Django project (one app, connects to Postgres, one `/api/health/` endpoint), a bare Vite React TS page served by the frontend container, and an `e2e` container with one Playwright smoke test (page loads, health endpoint returns OK).
- **Why first:** the evaluator's very first step is `make test`. Proving the pipeline now means every later stage is built on something known to work from a clean clone.
- **New concepts:**
  - *Django:* a **project** holds settings; an **app** holds models and views. We use one app. Settings read the database location from environment variables so Docker can provide them.
  - *TypeScript:* JavaScript plus types, checked at build time. Vite is the dev/build tool.
  - *Playwright:* drives a real browser (Chromium) from a script to click and check the page, like a robot user. It needs a browser installed inside its container, which is why that image is built from Docker Hub's `node`.

## Stage 2: Backend models and API
- **Build:** `Job` and `JobStatus` models, migrations, the four endpoints (GET list with current status, POST creates PENDING status, PATCH adds a new status row, DELETE cascades), CORS or proxy config.
- **Concepts:** a *model* is a Python class that becomes a database table; a *migration* is the generated script that creates it; a *serializer/view* turns rows into JSON. A foreign key with `on_delete=CASCADE` is what makes deleting a job delete its statuses.
- **Decision for you:** use Django REST Framework (standard, less code, one extra dependency) or plain Django views (no dependency, more manual code). I recommend DRF; it needs your approval per the CLAUDE.md rule.
- **Check:** E2E smoke test extended to hit the API (create, patch, delete) via Playwright's request client.

## Stage 3: Frontend UI
- **Build:** typed API client, job list, create form with empty-name validation, status dropdown per job, delete button, visible error message on failed calls, UI refreshes after each action, simple CSS.
- **Concepts:** a React *component* is a function returning UI; *state* is data that re-renders the UI when it changes. TypeScript *interfaces* describe the shape of API data (e.g. `Job`, `StatusType`) so mistakes are caught early.

## Stage 4: Real E2E tests
- **Build:** Playwright tests for the critical flows: create a job and see PENDING; change status and see the change; delete a job; empty-name validation. Use role/label locators and Playwright's auto-waiting, no fixed sleeps. Each test uses unique names so it is repeatable.
- **Concepts:** *locators* find elements the way a user would (by role or label); *auto-waiting* retries assertions until true, which keeps tests reliable.

## Stage 5: Performance for millions of jobs
- **Build:** paginated list endpoint (cursor/keyset pagination, stable ordering), a database index supporting "latest status per job", latest status fetched without per-row queries (no N+1), frontend loads pages on demand (infinite scroll or "load more") and renders only what is needed.
- **Concepts:** *N+1 query* is one query per row, which is slow at scale; *keyset pagination* stays fast on deep pages where offset pagination slows down; an *index* lets Postgres find rows without scanning the table. (Virtualized rendering and a denormalized `current_status` column are options to discuss, not assumed.)
- **Check:** E2E still passes; short README section explaining choices.

## Stage 6: README and clean-clone verification
- **Build:** `README.md` with setup, build, run, test via Make; design decisions; performance notes; time spent; prompt-engineering write-up drawn from `PROMPTS.md`.
- **Check:** fresh clone in an empty directory, run `make test` twice, confirm both pass and `make clean` leaves a clean slate.

## Stage 7: Stretch goals (on hold: none approved)
History view, filter/sort, details page with its own URL, frontend unit tests, backend unit tests. None are started without your go-ahead.

