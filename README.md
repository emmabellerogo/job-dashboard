# Job Management Dashboard

A small full-stack app for viewing, creating, updating the status of, and deleting computational jobs, with a per-job status history. Two optional stretch goals are included: **backend unit tests** and a **status history view**.

- **Backend:** Django 5.2 + Django REST Framework + PostgreSQL 16 (one Django project, one app)
- **Frontend:** React + TypeScript (Vite), plain CSS, served as static files by nginx
- **Tests:** Django unit tests for the API plus Playwright end-to-end tests, all run in Docker by `make test`
- **Everything runs through Docker and Make.** The host needs only `make`, `docker`, `docker compose` v2 and `bash`. Nothing else is installed on the host, and there is no `.env` file to create.

## Setup, build, run, test

All commands are run from the repository root.

| Command | What it does |
| --- | --- |
| `make test` | Builds everything, runs the backend unit tests, then starts the stack and runs the Playwright E2E tests, then tears the stack down. Exits non-zero if either set of tests fails. |
| `make build` | Builds the Docker images. |
| `make up` | Starts the whole stack (PostgreSQL, Django, frontend). Open <http://localhost:3000>. |
| `make stop` | Stops the running containers (data is kept). |
| `make clean` | Removes containers, volumes and networks, for a clean slate. |

```bash
make test    # run the E2E tests (first run downloads and builds images, so it takes a few minutes)
make up      # run the app at http://localhost:3000
make stop    # stop it
make clean   # remove everything it created
```

`make test` uses its own Docker Compose project (`jobdash-test`) with no published ports, so it never clashes with a running `make up` and does not need port 3000 free. It always tears down afterwards, so it can be run repeatedly. Only Docker Hub images are used (`postgres`, `python`, `node`, `nginx`). `make up` publishes the app on host port 3000, so that port must be free (`make test` does not need it).

**Network access during the first build.** The base images come from Docker Hub, but building them also downloads packages: Python packages from PyPI, npm packages, Debian packages (apt) and Playwright's Chromium from Playwright's download host. So the first `make test` needs general internet access, not only Docker Hub. Playwright's official image (on `mcr.microsoft.com`) was avoided because it is not on Docker Hub. Later builds reuse Docker's layer cache.

## How the stack is laid out

```
backend/    Django project (config/) with one app (jobs/): models, serializers, views, pagination, tests.py
frontend/   Vite + React + TypeScript source; built in Docker, served by nginx
e2e/        Playwright tests (their own Docker image)
docker-compose.yml         db, backend, frontend, and the e2e service (only used by `make test`)
docker-compose.ports.yml   publishes the frontend on host port 3000 (used only by `make up`)
Makefile
API.md      the exact API contract (paths, fields, status values, errors, pagination)
```

- **db**: `postgres:16-alpine` with a healthcheck.
- **backend**: runs migrations on start, then serves Django with gunicorn. Healthy once `/api/health/` can reach the database.
- **frontend**: nginx serves the built React app and proxies `/api/` to the backend, so the browser talks to a single origin (no CORS setup needed).
- **e2e**: Node plus Playwright's Chromium, running inside the Docker network and reaching the app at `http://frontend`. It starts only after every other service reports healthy (compose healthchecks, no fixed sleeps).

The API is documented in [API.md](API.md). In short: `GET /api/jobs/` (paginated), `POST /api/jobs/`, `PATCH /api/jobs/<id>/` (body `{"status_type": "RUNNING"}`), `DELETE /api/jobs/<id>/`, and the read-only `GET /api/jobs/<id>/history/` (a job's status changes, newest first, paginated the same way, 404 if the job does not exist).

## Design decisions

- **Status history is append-only.** `PATCH` never edits a status; it adds a new `JobStatus` row, so the history is kept. A job's current status is its newest `JobStatus`. Deleting a job cascades to its statuses.
- **Latest status is computed in the query, not stored.** The list query adds the newest status to each job with a subquery, in the same SQL statement. That keeps one source of truth (there is no second column to keep in sync) and matches the model in the assignment.
- **Keyset (cursor) pagination, not offset.** See the performance section.
- **No login.** The assignment has none, so authentication (and CSRF) is off in Django REST Framework.
- **One origin through nginx.** Avoids CORS configuration and mirrors how it would be deployed.
- **Typed frontend.** `types.ts` mirrors the API contract; `api.ts` is the only code that talks to the server, and turns both error shapes (`{"detail": ...}` and `{"field": [...]}`), network failures and non-JSON error pages into one readable message.
- **Small, separate frontend pieces.** `JobForm` (create, with empty-name validation), `JobRow` (one job: status dropdown and delete), `JobHistory` (a job's status history, shown when its row is expanded), `App` (state and the API calls).
- **Status history (stretch goal).** Every job row has a **History** button that expands a panel under the row: each status change with its time, newest first. It is read from `GET /api/jobs/<id>/history/`, which reuses the job list's keyset pagination (20 entries per page, a **Show older changes** button for the next page), so a job with thousands of changes never loads them all at once; the panel scrolls inside a fixed maximum height. The panel loads only when opened and reloads by itself when the job's status changes while it is open. An expandable row was chosen over a separate details page because it needs no router library.
- **Two layers of tests.** Backend unit tests (`backend/jobs/tests.py`, Django's built-in test runner, no extra library) call the real endpoints against PostgreSQL in a throwaway `test_jobs` database and cover: a status change adds a row and keeps the history, deleting a job deletes only its statuses, a list page takes exactly one SQL query, the pagination edges (first page, last page, an exact-fit page, past the end, empty database, a full walk), 400s for bad `limit` or `cursor`, and the history endpoint (newest first, only that job's rows, 404 for a missing or deleted job, read-only, two queries per page, the same pagination edges). They run first in `make test` and stop it early on failure. Playwright then tests the real UI end to end.
- **E2E tests are independent.** Every test creates jobs with unique names and a fixture deletes them afterwards (even when the test fails), so tests can run in any order, in parallel, and repeatedly. Locators are roles, labels and one `data-testid`, never CSS classes; waiting is Playwright's auto-waiting, never a fixed sleep.

## Performance: millions of jobs

**The problem.** Returning every job in one response would load millions of rows from the database, serialize them, send them over the network and make the browser render them. Each step breaks long before a million rows.

**Paginate with a cursor, not an offset.** `GET /api/jobs/` returns one page at a time (50 jobs by default, at most 100), newest first by `id`, plus a `next_cursor`: the `id` of the last job on the page, or `null` at the end of the list. The next page is "the 50 newest jobs with an `id` below the cursor". Postgres jumps straight to that spot in the primary-key index and reads 50 rows, so page 1 and page 20,000 cost the same. Offset pagination (`LIMIT 50 OFFSET 1000000`) has to walk and discard every skipped row, so it slows down the deeper you go. It also misbehaves while data changes: a job created or deleted between requests shifts every later page, so rows repeat or vanish. With a cursor, new jobs appear at the top and never disturb pages the user has not reached yet. The cost: you cannot jump to "page 400", and there is no total count (counting millions of rows on every request is slow, and "Load more" does not need one). The server fetches `limit + 1` rows to learn whether another page exists, instead of running a `COUNT`.

**Latest status without N+1 queries.** The current status of a job is its newest `JobStatus` row. It is computed inside the same SQL query as the page, by a subquery that reads the newest status for each of the 50 jobs, so a page is one query instead of 51. A composite index on `JobStatus (job, timestamp DESC, id DESC)` lets each lookup read the single newest row straight from the index, with no sorting.

**Measured, not assumed.** On a throwaway database with 250,000 jobs and 750,000 status rows (after `ANALYZE`), the first page, a deep page (cursor 125,000), the last page and a cursor past the end each took **1 SQL query**. Walking all 2,500 pages of 100 returned every job exactly once, in strictly descending order. `EXPLAIN (ANALYZE, BUFFERS)` of the deep-page query shows an index scan on the primary key and, for the status subquery, an index scan on the composite index with no sort step: about **0.23 ms** in total. With the composite index dropped (only the foreign-key index left) it took about 1.07 ms (4.6 times slower, since each job needed a sort); with every secondary index dropped, 3,403 ms (a full scan of the status table for each of the 101 jobs). The index is what makes this fast. These were one-off measurements in a scratch database; they are not part of the test suite.

**Frontend.** The page loads the first 50 jobs and shows a **Load more** button, which fetches the next page and appends it. Only pages the user asked for are in the DOM, so first paint renders 50 rows, not millions. Loading, error (press the button again to retry; rows already loaded stay) and end-of-list states are handled, and responses that arrive late or twice are ignored.

## Known limits and next steps

- **The list keeps growing.** Each Load more appends rows, so after many clicks the page holds many rows. The next step is windowed (virtualized) rendering, which keeps only the rows on screen in the DOM and caps its size. It was left out because it needs an extra library, which was outside the assignment.
- **Status is computed, not stored.** This is cheap because the query is limited to one page. If users needed to filter or sort millions of jobs by status, the next step would be a denormalized `current_status` column on `Job`, indexed and updated in the same transaction as each new `JobStatus`. The price is keeping two tables in sync, which is why it was not done up front.
- **`JobStatus` grows with every change.** The index keeps the "newest status" lookup logarithmic; old history could be archived.
- **The foreign key on `JobStatus.job` already has its own index**, which the composite index makes redundant. It costs a little write time and disk and is harmless at this scale.
- **The list endpoint is paginated, not a bare array.** The assignment says `GET /api/jobs/` should "list all jobs"; because of the millions-of-jobs requirement, it returns `{"results": [...], "next_cursor": ...}` (see [API.md](API.md)). A client that wants every job follows `next_cursor` until it is `null`.
- **Platforms tested.** Developed and tested on macOS with Docker Desktop, whose containers are Linux ARM64. The full `make test` was also run with the images forced to Linux x86_64 (`DOCKER_DEFAULT_PLATFORM=linux/amd64`, running under emulation): 19 passed. What that did **not** cover: native x86_64 hardware, Docker Engine on a real Linux host, Compose versions older than the one used here (5.8.1; `up --wait` and healthcheck conditions need Compose v2.1 or newer), and a user who needs `sudo` or the `docker` group to reach Docker.
- **Why Linux should behave the same, by inspection.** All base images are multi-architecture official images (`python`, `node`, `postgres`, `nginx`). The frontend lockfile includes the native `linux-x64` build tools. No bind mounts, so there are no host file-ownership or SELinux label issues; the only volume is a named Docker volume for PostgreSQL. No scripts depend on executable bits (containers start with `python`, `sh -c`, `npx`). File names match their imports exactly and no two names differ only by case. There are no Windows line endings. The Makefile uses only `bash` and features GNU Make 3.81 and 4.x share. Nothing uses macOS-only commands or `host.docker.internal`.
- **Stretch goals.** Done: backend unit tests and the status history view. Not done: filtering and sorting, a job details page with its own URL, frontend unit tests.
- **History order and "current" status.** The history is ordered by status row `id`, the job list picks the current status by `timestamp`, then `id`. Timestamps are set when the row is inserted, so they agree in normal use; in a tiny race between two simultaneous status changes on one job, the newest history entry and the list's current status could briefly differ. The history panel's rows also accumulate as older pages are loaded, like the job list. The backend tests assert the one-query-per-page claim, but the index claim (that Postgres uses the composite index, and how much faster that is) was measured by hand once on 250,000 jobs; no test checks it, so dropping the index would not fail the suite.

## Time spent

About **4 focused hours of work**.

## Prompt engineering write-up

The full prompt log, with what each prompt produced and every mistake found, is in [PROMPTS.md](PROMPTS.md). Claude Code did most of the writing; the notes below are how the prompts evolved and what went wrong.

**How the prompts were shaped**

1. **Plan before code.** The first prompt forbade code and asked for `intent.md` (the requirements, evaluation criteria and the "`make test` must pass from a clean clone" gate), `CLAUDE.md` (rules, including "ask before adding anything beyond the assignment") and a staged `PLAN.md`. Putting the gate and the rules in files meant later prompts could be short and the rules stayed in force across sessions.
2. **One small stage at a time, each ending in a passing `make test`.** The first stage was a feature-free Docker skeleton, because the evaluator's first step is `make test`. Later prompts said what to build and what to leave out ("don't start the frontend yet").
3. **Decisions before building.** For the test image, the prompt asked for the trade-offs and a recommendation first. Playwright's official image lives on `mcr.microsoft.com`, not Docker Hub, so a `node` image plus Chromium was chosen. For pagination, the prompt asked for the contract (`API.md`), the trade-offs against offset pagination and against a stored status column, and a recommendation, and waited for approval before any code.
4. **Contract first, then parallel work.** The API contract was written before code, and backend and frontend subagents were each bound strictly to it, so they could work at the same time without disagreeing about the response shape.
5. **Verification asked for explicitly.** "Run `make test` twice" (three times later), "measure the query count and confirm the index is used, don't just assert it", and "fresh clone, empty directory".
6. **A separate reviewer who has not seen the build.** After building, a fresh subagent reviewed the frontend (Stage 3) and the pagination work (Stage 5) against the contract and the assignment. Because it had not seen the build, it found things the builder had stopped seeing.

**What the AI got wrong, and how it was fixed**

- **An unverified first stage.** The cloud session that wrote the Docker skeleton could not run `make test` (Docker Hub answered `429 Too Many Requests`), so it said so and pushed to a branch rather than to `main`. The stage was verified locally later; it passed twice without changes.
- **A silent shell failure.** A `sed` command to add a dependency did nothing on macOS (BSD `sed` does not understand `\n`). It was noticed when the file was printed, not from an error, and redone in Python.
- **Missing behaviour in the first frontend.** The independent review found: a job created before the first list load finished could be overwritten by the late response; a failed load also said "No jobs yet"; a job deleted elsewhere left a dead row after a 404; the error banner was never cleared; and only the create flow had a test. All were fixed.
- **Tests that could not fail.** A first attempt to check that a new test catches a bug broke the build instead (TypeScript rejects unused code), proving nothing. It was redone with a mutation that compiles, and the tests then failed as they should.
- **Stress testing found what repeated runs did not.** The new history test failed once in three runs, during a period when the whole machine was slow (every test took 10 to 100 times longer). Rather than assume that was the cause, the test was run 40 times in parallel (all passed), and the whole suite repeated under parallel load. That stress run exposed a weakness in two older tests: they assumed a job would land on the second page, which fails when other tests' jobs interleave. They were changed to keep clicking "Load more" until the job appears. The stress run first seemed to show the fix failing, but it was running a stale Docker image of the tests; rebuilding it fixed that, and 300 of 300 test runs then passed.
- **Layout bugs that tests cannot see.** The first phone layout let the dropdown run off the card, and the first fix truncated "COMPLETED". Both were found by looking at screenshots, since E2E tests do not check layout.
- **A flaky-by-design test.** A test counted rows right after an error banner disappeared, but the banner clears when the click starts, before the data arrives. It failed twice, and now waits for a specific row.
- **Edge cases the pagination reviewer caught.** Deleting every loaded row left "No jobs yet" with no way to load more; a huge numeric query value would have returned a 500 instead of a 400.
- **Limits of the process.** One reviewer could not render the PDF, so it judged the assignment from the requirement summaries; the PDF was checked directly afterwards.
