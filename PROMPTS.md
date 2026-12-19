# PROMPTS.md

Running log of prompts and what the AI produced. For each entry: the prompt, what it produced, what the AI got wrong and how it was fixed, and how the prompt was refined.

## 1. Planning kickoff (Stage 0)

**Prompt:**
> Read assignment.pdf. Don't write any code yet. Create an intent.md file with the requirements, evaluation, and constraints that make test must pass from a clean clone with only make, docker, docker compose v2, and bash installed. Also create a CLAUDE.md file with the project's commands and ensure the rule that "ask before adding anything beyond the assignment." Start a PROMPTS.md file logging my prompts and what you produced. Propose a staged build plan that starts with a Docker skeleton where make test has to pass before any features are built. I am new to Django, TypeScript, and Playwright so place explain each stage briefly. Commit and push to Github after each stage.

**Produced:**
- `intent.md`: requirements, evaluation criteria and constraints from the PDF, with the `make test` clean-clone gate at the top.
- `CLAUDE.md`: rules (including "ask before adding anything beyond the assignment"), the Make commands, planned architecture, gotchas.
- `PLAN.md`: staged plan (Docker skeleton first, then backend, frontend, E2E, performance, README, stretch), with a short explanation of the Django, TypeScript and Playwright concepts in each stage, and three open questions.
- This file.

**AI mistakes and fixes:** none yet.

**Notes for refinement:** the prompt asked for code-free planning first, which keeps the plan reviewable before any build. Flagged risk found while planning: Playwright's official image lives on `mcr.microsoft.com`, which is not guaranteed reachable under the assignment's "Docker Hub only" assumption.

## 2. Branch policy

**Prompt:**
> Work on main or merge into main after every stage, and make sure main always has the latest passing clone

**Produced:** added rule 8 to `CLAUDE.md` (merge and push `main` after each stage, only once `make test` passes). Fast-forwarded `main` to include Stage 0 and pushed it.

**AI mistakes and fixes:** none.

## 3. Plan approval and Stage 1

**Prompt:**
> Approve the plan with changes. Use DRF. For the Playwright image, explain trade offs between the official image and node with Chromium and recommend one before building. Serve the build frontend, not the Vite dev server. Tests should run from inside the Docker network. Add a .gitignore. No stretch goals for now. Do stage 1 only

**Produced:** Docker skeleton: `Makefile`, `docker-compose.yml`, `docker-compose.ports.yml`, `.gitignore`/`.dockerignore`s, a bare Django project with one app and `/api/health/` (checks the database), a Vite React TS placeholder built and served by nginx with `/api/` proxied to Django, and an `e2e/` Playwright container with two smoke tests that run inside the Docker network.

**Playwright image trade-offs (recommendation: Docker Hub `node` + `npx playwright install --with-deps chromium`):**
- Official image (`mcr.microsoft.com/playwright`): browsers pre-installed and version-matched, fast to build. But it is hosted on Microsoft's registry, not Docker Hub, and the assignment only guarantees Docker Hub. If the evaluator's network blocks it, the gate fails at the first step.
- `node` + Chromium: the base image is on Docker Hub; Playwright downloads Chromium from its own CDN and apt supplies system libraries during the build. This is slower to build (cached after the first time) and adds a CDN host, but npm and apt are already needed for the rest of the stack. The Playwright version is pinned exactly in `package-lock.json`, so the browser always matches.
- Option not chosen: Debian's `chromium` apt package. Avoids the Playwright CDN but can mismatch the Playwright version, which causes flaky failures.

**AI mistakes and fixes:** none found in code review so far. Verification limits in this session: see the Stage 1 status below.

**Stage 1 status:** NOT yet verified with `make test`. In the cloud session Docker Hub kept answering `429 Too Many Requests` to image pulls, so no image could be built or run. Checked instead: both compose files parse (`docker compose config`), `make -n test` shows the intended recipe, Django `manage.py check` is clean, and the frontend `npm run build` succeeds. Per the main-branch rule, Stage 1 is pushed to the working branch only, not merged to `main`, until `make test` passes.

## 4. Stage 1 verification and merge to main

**Prompt:**
> This is a take-home. Read intent.md, CLAUDE.md and PLAN.md. Stage 1 was written in a cloud session and pushed to the branch claude/upbeat-goldberg-yyj2jj, but make test never ran because Docker Hub rate-limited it. Fetch that branch, check it out, and run make test here. Fix whatever fails. Only when it passes twice in a row, merge into main and push. Log everything in PROMPTS.md.

**Produced:**
- Fetched and checked out `claude/upbeat-goldberg-yyj2jj` locally (the planning docs only exist on that branch, not on `main`).
- Ran `make test` twice on the clean checkout. Both runs pulled images successfully (no rate limit this time), built all images, brought the stack up through the compose healthchecks, and ran the two Playwright smoke tests: 2 passed each time, exit code 0 (second run's exit code captured explicitly; the first run's was not, but its output showed 2 passed and the teardown completed).
- Merged the branch into `main` and pushed.

**AI mistakes and fixes:** none found. Nothing failed, so no code changes were made. The only slip was in the process: the first run's exit status was lost because of how it was piped, so the second run was recorded with an explicit `EXIT 0`.

**Stage 1 status:** VERIFIED. `make test` passes from the checked-out tree, twice in a row. Note that this verifies the working tree on this machine, not a fresh clone in an empty directory; that check is Stage 6.

## 5. Stage 2: backend models and API

**Prompt:**
> Start stage 2. First write down the exact API contract in a short file including the endpoint paths, response and request fields, and allowed status values. Build the backend (models, migrations, DRF endpoints with the latest status returned without N+1 queries). Extend the smoke test to create, patch, and delete a job through the API. Run make test twice and only then merge to main and log it in PROMPTS.md. Don't start the frontend yet.

**Produced:**
- `API.md`: the contract, written before the code (paths, request and response fields, the four status values, status codes, error shape).
- `backend/jobs/models.py`: `Job` and `JobStatus` (FK with `CASCADE`, `TextChoices` for the four statuses, index on `job, -timestamp, -id`); migration `0001_initial.py` generated inside the backend image.
- `backend/jobs/serializers.py` and `views.py`: a `JobViewSet` with only list, create, partial update and delete (no `PUT`, no detail `GET`). The current status comes from a `Subquery` annotation on the queryset, so the list is a single SQL query. Create and PATCH run in a transaction.
- DRF added to `requirements.txt` and `settings.py`. Authentication is off (no login in the assignment, and session auth would demand CSRF tokens).
- Smoke test extended: create, list, PATCH, list again, delete, delete again (404), plus a test for bad input (blank name, missing name, invalid status, unknown job). Names are unique per run so it is repeatable.

**Verified beyond the E2E tests** (throwaway database, since the API cannot show history): listing 25 jobs ran 1 query; a job patched twice had statuses PENDING, RUNNING, COMPLETED with the current one COMPLETED; deleting it removed all 3 status rows.

**AI mistakes and fixes:**
- First draft used `CreateModelMixin` plus an override that re-read the job afterwards, which was convoluted. Replaced with one explicit `create`.
- A `sed` command for adding DRF to `requirements.txt` failed silently on macOS (BSD `sed` does not understand `\n`). Caught when the file was printed; redone with Python.
- `updated_at` would not have changed on a status PATCH, because `auto_now` only fires when the field is in `update_fields`. Listed it explicitly.

**Result:** `make test` passed twice in a row (4 tests each, exit 0).

## 6. Stage 3: frontend UI, with an independent review

**Prompt:**
> Start stage 3. Build the types API client based off of API.md, the job list, a create form that rejects an empty name, a status dropdown per job, a delete button, and a visible error messgae when a call fails (handle error shapes from API.md) and UI that updates after each action. Keep a simple style. Add a Playwright test for the create flow, run make test twice, then merge to main and make sure to keep logging prompts in PROMPTS.md. Use a separate subagents after building and passing make test twice that has not seen the build to act as a reviewer and review the frontend against API.md and the assignment.pdf's frontend requirments and grading criteria. Fix anything real it finds and note what it caught in PROMPTS.ms.

**Produced (first build, committed after `make test` passed twice, 5 tests):**
- `frontend/src/types.ts` (`Job`, `StatusType`, mirroring API.md), `api.ts` (typed client; an `ApiError` whose message handles both error shapes in API.md, `204`, non-JSON bodies and network failure), `JobForm.tsx` (trims, rejects an empty name with a message, no API call), `JobRow.tsx` (name, status badge, status dropdown, delete button), `App.tsx` (state; the list updates from each response), `styles.css` (plain CSS, no library).
- `e2e/tests/create-job.spec.ts`: create a job, see it with PENDING.

**Independent review:** a fresh subagent that had not seen the build read `frontend/src`, `API.md`, `assignment.pdf` and `intent.md` (read-only) and reported. API paths, fields, status values and error-shape handling all matched. It found five real problems, all fixed:
1. **Test gap.** Only create was tested; the PDF's status-change flow, delete, validation and error display were not. Added `job-actions.spec.ts`: status change (checked again after a reload, so it proves the server saved it), delete, empty name (also checks that no POST is sent), a failed create (mocked 400 in the `name` field shape; the typed name is kept), a failed list load with Retry. Shared helpers in `helpers.ts`.
2. **Race.** A job created before the first list load finished could be wiped when the load result arrived. The form is now disabled until the first load settles.
3. **Misleading empty state.** A failed load showed the error and "No jobs yet". Now it shows the error and a "Retry loading jobs" button instead.
4. **Stale row on 404.** Changing or deleting a job already deleted elsewhere left a dead row. `ApiError` now carries the HTTP status and a 404 removes the row (still shows the message).
5. **Error banner never cleared.** It is now cleared when the next action starts.
- Also taken from its nits: a 200 with an unreadable body now raises an error instead of returning null, and DRF's `non_field_errors` is shown without a field prefix.
- Left alone (nits): refocusing the input, a delete confirmation, a `useJobs()` hook, runtime validation of status values. Not needed at this size.

**AI mistakes and fixes:** all five items above were mine; I had not thought about the create/load race or 404s. Not covered by a test: the 404 stale-row path and the create/load race fix (both checked by reading the code only).

**Result:** after the fixes, `make test` passed twice in a row (10 tests each, exit 0).

## 7. Visual redesign (plain CSS)

**Prompt:**
> Do a visual redesign of the frontend using plain CSS only, no new libraries, and no external fonts or CDNs, because the build must work offline from Docker Hub. Aim for a clean, modern look like a polished SaaS dashboard: system font stack, centered card with soft shadow and rounded corners, one accent colour in CSS variables, header with title and subtitle, create form on one row, job cards with name left and badge/dropdown/subtle delete right (red on hover), pill badges per status, styled inputs and custom-looking dropdown with hover/focus/disabled and transitions, empty/loading states, a clear error banner with a Retry button, created date in muted text, phone-width layout, dark mode via prefers-color-scheme. Keep all existing labels and roles so the E2E tests still pass. Run `make test` twice, then merge to main and log it in PROMPTS.md.

**Produced:**
- `frontend/src/styles.css` rewritten: all colours are CSS variables (one indigo accent; a separate set of variables per status badge), swapped under `prefers-color-scheme: dark`; system font stack; focus rings, hover, disabled and `transition`s; reduced-motion respected. The dropdown is a native `<select>` with `appearance: none` and an inline SVG arrow (a data URI, so nothing is fetched). No new dependencies, fonts or CDNs.
- Small markup changes only: a card wrapper and header with subtitle (`App.tsx`), the created date as a `<time>` element and name/controls wrappers (`JobRow.tsx`), button classes, a spinner in the loading state, a friendlier empty state, and the error banner now wraps the `role="alert"` text plus the existing "Retry loading jobs" button (shown only when the initial load failed). All labels, roles and button names are unchanged, so no test needed editing.

**Checked visually** in the browser pane (light, dark, and a 375px phone width) against real data.

**AI mistakes and fixes:** the first phone layout let the dropdown run past the card edge; my first fix then cut "COMPLETED" to "COMPLET" because the dropdown shared a line with the badge and Delete. Final layout: badge and Delete on one line, dropdown full width below. Both found by looking at screenshots, not by the tests, which do not check layout. Not looked at on screen: the error banner and the empty state (only covered for text by the E2E tests).

**Result:** `make test` passed twice in a row (10 tests each, exit 0), re-run after the last CSS change.

## 8. Stage 4: E2E coverage of the review fixes and a reliability pass

**Prompt:**
> Now let's start on stage 4. Add tests for the 404 stale row fix and the create/load race if they can be tested reliably. Then do a reliability pass over all the E2E tests against the new styling. Specifically no fixed sleeps, use row or label locators, use unique job names so reruns pass, and make sure no test depends on another test or on the order they run in. Run make test three times in a row, then merge to main and log.

**Produced:**
- Both were testable reliably, with no sleeps:
  - **404 stale row (2 tests):** the job is created through the API, shown in the page, then deleted through the API behind the page's back; then the UI is asked to change its status (and, in a second test, to delete it). The test expects the error banner and the row gone.
  - **Create/load race (1 test):** the first `GET /api/jobs/` is held at a gate the test releases. While held, the test asserts the "Loading jobs…" state and a disabled form; after release it creates a job and expects both the pre-existing job and the new one in the list.
- **Mutation check:** I temporarily broke the code under test (form never disabled, 404 never removes the row). All three new tests failed, so they do detect those bugs. Code restored byte for byte afterwards.
- **Reliability pass** over all tests, with these findings:
  - `getByText("PENDING").first()` could match the badge or a dropdown option, and relied on `.first()`. Replaced with a `data-testid="status-badge"` on the badge, scoped to the row (one added attribute in `JobRow.tsx`).
  - Cleanup ran at the end of each test, so a failure part-way left rows behind. Replaced `helpers.ts` with `fixtures.ts`: a `jobName` fixture that builds unique names and deletes those jobs in teardown even if the test failed.
  - All locators are now row-based (`jobRow`), label-based or role-based. No sleeps, no `waitForTimeout`, no `nth`, no CSS-class selectors, so the restyle cannot break them.
  - Each test creates its own uniquely named data and never reads another test's, so any order or parallel run is fine (Playwright runs the files in parallel workers and they passed).
  - The smoke tests were already independent (unique names, lookups by id).

**AI mistakes and fixes:** my first mutation attempt removed a line and the TypeScript build failed on unused code (`noUnusedLocals`), so it proved nothing; redone by changing a comparison value instead (`404` to `999`) so the mutant compiled.

**Result:** `make test` passed three times in a row (13 tests each, exit 0).

## 9. Stage 5: performance for millions of jobs (contract first, parallel subagents, review)

**Prompts:**
> Start Stage 5, performance for millions of jobs, using subagents. [Contract first: update API.md with keyset pagination, explain the trade-offs against offset pagination and against a stored `current_status` column, recommend, and wait for approval. Then a backend subagent and a frontend subagent in parallel, strictly bound to the contract; I integrate and update the E2E tests; a fresh reviewer checks everything; draft a reusable performance section; `make test` three times; merge and log.]

> Approve, build it

**Produced:**
- **Contract (me, before any code, then approved):** `API.md`: `GET /api/jobs/?limit=&cursor=` returns `{"results": [...], "next_cursor": "<id>" | null}`, `id` descending, default 50, max 100, no total count, field-keyed 400 errors. Recommendations approved: keyset over offset; latest status computed in the query rather than stored.
- **Backend subagent:** `backend/jobs/pagination.py` (`JobCursorPagination`, limit+1 trick, strict cursor parsing); one line in `views.py`. It found the existing index `(job, -timestamp, -id)` already right, so no migration. It measured on 250,000 jobs / 750,000 statuses (numbers below).
- **Frontend subagent:** typed `JobPage`, `listJobs(cursor?)`, a "Load more" button that appends the next page, a "Loading more…" busy state, errors in the existing banner (loaded rows and cursor kept so it can be retried), an end-of-list message, protection against double clicks and stale responses, matching CSS. It only ran the Docker build (type-check); it had no running backend.
- **Integration (me):** updated the smoke tests for the new response shape; made the cleanup fixture walk pages; added tests: cursor walk through the real API (no gaps or repeats, descending), bad `limit`/`cursor` values, "Load more" with 52 real jobs (second page appended, every job exactly once), a failed Load more that is retried, end of list (mocked), emptying a page.

**Independent review** (fresh subagent, read-only). Real findings, fixed:
1. A numeric `limit`/`cursor` of more than 4,300 digits would crash Python's `int()` and return a 500 instead of the documented 400. Added a length check before the conversion. (Not reachable through gunicorn's default 4,094-character request-line limit, so this is hardening; the new test sends 4,000 digits.)
2. If the user deleted every loaded row while older pages existed, the UI showed "No jobs yet" with no way to load more. The empty state now needs `next_cursor === null`; the list plus Load more shows otherwise. New test.
3. The DOM grows as pages are appended with no acknowledgement. Added a code comment and it is stated as a known limit in the performance notes below. I did not add virtualization: it needs a new library, which needs your approval (CLAUDE.md rule 1).
- Also strengthened the Load more test from "more than 50 rows" to "each of the 52 jobs appears exactly once".
- Not done: the README itself (Stage 6); backend unit tests (a stretch goal not approved; the E2E cursor-walk test covers behaviour, but nothing asserts the query count, which was only measured by hand); focus handling after Load more; cleanup fixture walks the whole table when a registered name was never created (harmless on the fresh test database).

**AI mistakes and fixes:**
- My new "failed Load more" test counted rows right after the alert disappeared, but the app clears the alert when the click starts, before the page arrives, so it failed twice. I now wait for a specific job row instead of counting.
- The reviewer could not render `assignment.pdf` (no `pdftoppm`), so it judged the assignment from `intent.md`/`PLAN.md`. The PDF-specific check is only as good as those summaries.
- The "emptying a page" test was not mutation-checked (unlike the Stage 4 tests): I did not confirm it fails with the old code.

**Result:** `make test` passed three times in a row after the review fixes (19 tests each, exit 0, about 5 to 8 s of test time).

### Draft performance section (reusable in the README)

> **Handling millions of jobs**
>
> *The problem.* Returning every job in one response would load millions of rows from the database, serialize them, ship them over the network and make the browser render them. Each of those steps breaks long before a million rows.
>
> *Paginate with a cursor, not an offset.* `GET /api/jobs/` returns one page at a time (50 jobs by default, at most 100) ordered newest first by `id`, together with a `next_cursor`: the `id` of the last job in the page, or `null` at the end of the list. The next page is "the 50 newest jobs with an `id` below the cursor". Postgres jumps straight to that spot in the primary-key index and reads 50 rows, so page 1 and page 20,000 cost the same. Offset pagination (`LIMIT 50 OFFSET 1000000`) has to walk and throw away every skipped row, so it slows down the deeper you go. It also misbehaves while data changes: a job created or deleted between requests shifts every later page, so rows repeat or vanish. With a cursor, new jobs appear at the top and never disturb a page the user has not reached yet. The cost: you cannot jump to "page 400", and there is no total count (counting millions of rows on every request is slow, and "Load more" does not need one). The server fetches `limit + 1` rows to learn whether a next page exists, instead of running a `COUNT`.
>
> *Latest status without N+1 queries.* The current status of a job is the newest `JobStatus` row. It is computed inside the same SQL query as the page, with a subquery that reads the newest status for each of the 50 jobs on the page, so a page is one query instead of 51. A composite index on `JobStatus (job, timestamp DESC, id DESC)` lets each lookup read the single newest row straight from the index, with no sorting.
>
> *Measured, not assumed.* On a throwaway database with 250,000 jobs and 750,000 status rows (after `ANALYZE`): the first page, a deep page (cursor 125,000), the last page and a cursor past the end each took **1 SQL query**. Walking all 2,500 pages of 100 returned every job exactly once, in strictly descending order. `EXPLAIN (ANALYZE, BUFFERS)` of the deep-page query shows an index scan on the primary key and, for the status subquery, an index scan on the composite index with no sort node: about **0.23 ms** in total. With the composite index dropped (only the foreign-key index left) it took about 1.07 ms (4.6 times slower, because each job needed a sort); with every secondary index dropped, 3,403 ms (a full scan of the status table for each of the 101 jobs). The index is what makes this fast. (These were one-off measurements in a scratch database, not part of the test suite.)
>
> *Frontend.* The page loads the first 50 jobs and shows a "Load more" button, which fetches the next page and appends it. Only pages the user asked for are in the DOM, so the first paint renders 50 rows, not a million. Loading, error (retry by pressing the button again, rows already loaded stay) and end-of-list states are handled, and responses that arrive late or twice are ignored.
>
> *Known limits and next steps.* (1) Rows accumulate: after many clicks the list is long. Windowed (virtualized) rendering, which keeps only the visible rows in the DOM, would cap that; it needs a library, so it was left out. (2) The current status is computed, not stored. If users needed to filter or sort millions of jobs by status, a denormalized `current_status` column on `Job` (updated in the same transaction as each new `JobStatus`) with an index would be the next step, at the price of keeping two tables in sync. (3) The `JobStatus` table grows with every status change; the index keeps the "newest status" lookup logarithmic, and old history could be archived. (4) The foreign key on `JobStatus.job` already has its own index, which the composite index makes redundant; it costs a little write time and disk and is harmless at this scale.

## 10. Stage 6: README and fresh-clone verification

**Prompt:**
> Yes, start Stage 6. Write README.md with: a short overview, setup/build/run/test using only the Make commands, how the stack is laid out, design decisions (including keyset pagination and computing the latest status in the query), a performance section based on the draft in PROMPTS.md, known limits (the growing list and virtualization as the next step, the stored current_status column as the next step if filtering is added), time spent: 3, and a prompt-engineering write-up drawn from PROMPTS.md. Do the fresh-clone check: clone the GitHub repo into an empty directory, run make test twice there, and confirm make clean leaves a clean slate. Fix anything that breaks, check everything against the real assignment.pdf and the grading criteria, and tell me what you found.

**Produced:**
- `README.md`: overview, Make-only setup, stack layout, design decisions, performance section (from the entry 9 draft, with its measured numbers), known limits, time spent (3 hours; I took "3" to mean hours), prompt-engineering write-up.
- Read the real `assignment.pdf` text for the first time. The earlier reviewer could not render it (no `pdftoppm`); I extracted the text with macOS PDFKit through a throwaway Swift script, with nothing installed.
- **Fresh-clone check** (GitHub clone of the pushed branch into an empty temporary directory): (1) cold build of all images with `--no-cache`, so every `npm ci`, `pip install` and the Chromium download really ran: succeeded; (2) `make test` twice: 19 passed both times, exit 0; (3) `make clean`: no containers, volumes or networks left for the clone's project or for `jobdash-test`; (4) `make up`, a health check, a create and a list through the API, the frontend returning 200, `make stop`, `make clean`: all fine (the clone's published port was changed to 3100 in the throwaway clone only, because the original stack holds port 3000).

**Audit against the real PDF and grading criteria:** every core requirement is met, plus the deliverables (both Dockerfiles, compose file, Makefile with the five targets, README with time, performance and prompt write-up). Findings:
1. **Deviation to flag:** the PDF says `GET /api/jobs/` should "list all jobs". We return a page object (`{"results": [...], "next_cursor": ...}`), a deliberate choice for the millions-of-jobs requirement. A grader who curls the endpoint and expects a bare array will see something different. Stated in the README's known limits and in `API.md`.
2. **Network assumption:** the PDF only guarantees `make`, `docker`, `docker compose` v2, `bash` and Docker Hub access. Building still downloads from PyPI, npm, apt and Playwright's CDN. Unavoidable for any approach (even the official Playwright image only covers the browser), but now stated in the README.
3. Small fixes made: README now says `make up` needs port 3000 free; `PLAN.md` no longer says "pending approval".
4. Not verified: only tested on macOS with Docker Desktop, not on Linux; the image cache was cold for the clone's build but the pulled base images were already on the machine, so a cold Docker Hub pull (and rate limiting, which broke the first session) was not exercised.
5. The `make up` stack from earlier in the session is still running with the pre-pagination images (it returns a bare array); `make up` rebuilds it.

**AI mistakes and fixes:** none new in code. Process slips: the first PDF read failed and I kept relying on summaries in earlier stages (the audit above is the first against the actual text); and a cleanup `rm -rf` of the temporary clone, chained into the commit command, was blocked by a safety check and took the whole command down with it, so the commit and merge had to be redone without it. The temporary clone is left for the user to delete.

**Result:** no code changed in this stage, so the clone test above (branch commit 3dc6eb5, which contains all the code now on `main`) applies to what is merged; the README and PLAN edits after it are text only.

## 11. Linux x86_64 / Docker Engine risk review

**Prompt:**
> Review the repo for risks when run on Linux x86_64 with Docker Engine instead of macOS with Docker Desktop: file permissions and executable bits, filename case sensitivity, line endings, volume ownership, architecture-specific images or downloads, and any use of macOS-only behavior. Fix real risks and note the rest in the README's known limits.

**Found:**
- **The biggest finding was about my own testing:** Docker Desktop here runs Linux ARM64 containers, so every `make test` in Stages 1 to 6, including the fresh-clone check, ran on ARM. Linux x86_64, the evaluator's likely platform, had never been run.
- So I ran it: `DOCKER_DEFAULT_PLATFORM=linux/amd64 make test`. The first attempt failed only because the local Docker image store held just the ARM variant of `postgres:16-alpine` (a limit of this test setup, not the repo); after pulling the amd64 variant from Docker Hub it passed: images confirmed `linux/amd64`, 19 passed, exit 0. It ran under emulation, about 12 times slower (59 s of tests against 5 s), with every test still inside its default timeouts, which is useful evidence the tests are not timing-fragile.
- By inspection, no problems: no executable bits needed (no scripts), no CRLF line endings, no names differing only by case, imports match file names exactly, no bind mounts (only a named volume, so no ownership or SELinux issues), the frontend lockfile includes `linux-x64` native bindings, all base images are multi-architecture official images, no macOS-only commands or `host.docker.internal`, `.DS_Store` ignored and not tracked, Makefile portable between GNU Make 3.81 and 4.x.

**Fixed:** nothing in the code (no real risk found). **Documented** in the README's known limits: what was tested (ARM natively, x86_64 emulated) and what was not (native x86_64 hardware, real Docker Engine on Linux, older Compose v2 versions, `sudo`/docker-group setups), plus why Linux should behave the same.

**AI mistakes and fixes:** my first grep for macOS-isms silently failed (an unmatched `zsh` glob) and returned no output that looked like "nothing found"; I noticed it had not run and redid it with `git grep`. Also, running the x86_64 build replaced the local `jobdash-test-*` images with amd64 ones; a native `make test` afterwards restored ARM and passed (19 tests).

**Result:** x86_64 (emulated) `make test`: 19 passed. Native `make test` after the README edit: 19 passed. No code changed.

## 12. Stretch goal: backend unit tests inside `make test`

**Prompts:**
> Okay, I want to add one stretch goal: backend unit tests. They should run as part of make test, so we don't need anything new on the host. Please cover these: changing a status adds a new row and keeps the old history, deleting a job deletes its statuses, a list page only takes one SQL query, the pagination edges work (first page, last page, past the end), and bad limit or cursor values return a 400. Before you write anything, tell me what you plan to test and how, and if you need any new library, ask me first. When it's done, run make test three times in a row, then merge to main and log it in PROMPTS.md. If it makes make test flaky or a lot slower, stop and tell me.

> Approve, build it

**Plan (given first, approved before any code):** Django's built-in test runner plus DRF's `APITestCase`: no new library. Tests call the real endpoints against PostgreSQL in a throwaway `test_jobs` database, each test in a rolled-back transaction. Slowness guideline I stated: stop if more than about 10 extra seconds.

**Produced:**
- `backend/jobs/tests.py`: 14 tests: status change adds rows and keeps history (and moves `updated_at`); delete removes only that job's statuses and a second delete is 404; a list page is exactly 1 SQL query (`assertNumQueries(1)`, first and later page) and shows the newest status; pagination: first page of 50 newest, short last page with no cursor, a page that exactly uses up the jobs has no cursor, past-the-end and empty database give an empty page, a cursor above every id gives the whole list, a full walk returns each job once newest first; 400s keyed by the bad field for `limit` and `cursor`.
- `Makefile`: `make test` now runs `docker compose run --rm -T backend python manage.py test --noinput` after building and before starting the stack for Playwright. A failure stops early with the output.
- README and CLAUDE.md updated (test layers, the old "no backend unit tests" limit replaced).

**Speed and flakiness:** baseline (3 runs before): 21, 19 and 18 s. With the backend tests (3 runs): 20, 20 and 20 s: about one second more. The suite itself runs in 0.16 s. No flakiness in any run: no sleeps or real clock waits.

**Mutation check** (each break applied on its own, `make test` expected to fail, then restored): no extra "limit + 1" row (5 tests failed), overwrite history instead of adding a row (2), no cascade on delete (1), per-job status lookup instead of the subquery (the one-query test), accept negative cursors (the bad-cursor test), PATCH not updating `updated_at` (1). All six were caught by the test meant to catch them.

**AI mistakes and fixes:** my first version of the "past the end" test used a huge cursor (`10**18`) and expected an empty page. That was my misunderstanding, not a bug: the list is newest first, so "past the end" means a cursor at or below the oldest id, and a huge cursor correctly returns the whole list. Fixed the test and added the huge-cursor behaviour as its own test. This also shows the wording in `API.md` ("a cursor beyond all rows") is ambiguous; I left `API.md` as is.

**Still not covered by tests:** that Postgres actually uses the composite index (measured by hand once; dropping the index would not fail the suite).

**Result:** `make test` passed three times in a row (14 backend + 19 E2E tests, exit 0), and once more after the mutation runs and doc edits.

## 13. Clarify the cursor semantics in API.md

**Prompt:**
> Clarify the cursor working in API.md, results have an id lower than the cursor, so a cursor at or below the oldest id returns an empty page and a very large cursor returns the whole list. fix the docs, no code changes, commit and push to main

**Produced:** `API.md` only. The list endpoint section now states that a page is the `limit` newest jobs with `id < cursor` (the cursor job is never included); a cursor at or below the oldest id (including `0`) gives an empty page with a null `next_cursor`; a very large cursor gives the whole list, as if omitted; the largest accepted value is the PostgreSQL `bigint` maximum (larger is a 400). This settles the ambiguity entry 12 left open ("a cursor beyond all rows"); the behaviour matches the backend tests added there.

**One judgement call:** the old text called the cursor "opaque", which contradicts documenting what it means. The table row now says to pass it back unchanged and that it is currently a job `id` as a digit string, so clients should still not build cursors themselves, but the contract no longer hides how it works.

**AI mistakes and fixes:** none. No tests re-run, since no code or test file changed (docs only).

## 14. Stretch goal: status history view

**Prompts:**
> Okay, second stretch goal: a status history view. I want to be able to open a job and see its whole history, like PENDING then RUNNING then COMPLETED, with the time of each change, newest first. Before you build anything, update API.md with the new read endpoint and tell me how you'd show it in the UI. I'm leaning toward expanding a job's row, but tell me if you think something else is simpler. Also tell me how it should behave if there are lots of statuses, and if you need a new library, ask me first. After I approve, build the backend and the frontend, keep the existing labels and roles so the old tests still pass, and add tests for it: backend tests for the new endpoint (a missing job should be a 404) and one Playwright test that changes a status and checks the history shows it. Run make test three times in a row, then merge to main and log it in PROMPTS.md. After that, redo the fresh-clone check once, and update the README so it covers both stretch goals and the new endpoint. If it makes make test flaky or a lot slower, stop and tell me.

> Approve, build it

**Plan (given first, approved before any code):** `GET /api/jobs/<id>/history/`, newest first, same keyset pagination as the job list (default page 20, max 100); UI is an expandable row (simplest: no router library; a separate details page would need one); lots of statuses: 20 at a time, a "Show older changes" button (deliberately not named "Load more", because the existing tests find the list's button by that name), a scrolling panel with a maximum height; no new library. API.md was updated first.

**Produced:**
- **Backend:** `history` action on the existing viewset; `StatusEntrySerializer`; `StatusHistoryCursorPagination` (the job list's class with a default of 20, via a `default_limit` attribute). The job existence check uses `get_object_or_404(Job.objects.only("id"))` so it does not also compute the latest-status subquery: a history page is 2 queries.
- **Frontend:** `JobHistory.tsx` (mounted only while a row is expanded; loading, error with retry, older-changes button, stale-response guard; reloads from the first page when the job's `updated_at` changes, so an open panel shows a new change live), a "History for <name>" toggle with `aria-expanded`/`aria-controls`, typed `StatusEntry`/`HistoryPage`, `listHistory` in `api.ts`, CSS (including dark mode and the phone layout).
- **Tests:** 12 new backend tests (newest first, entry fields, first entry equals the current status, only that job's rows, a missing or non-numeric id and a deleted job are 404, read-only (405 for POST/PATCH/PUT/DELETE), 2 queries per page, default page of 20, a full walk of 45 rows in pages of 20/20/5, exact-fit page, cursor edges, bad `limit`/`cursor` give 400); 1 Playwright test (open the history, change the status twice with the panel open, check the entries and their order after each change, and that the toggle closes it).

**Flakiness investigation (you asked me to stop and tell you):**
- Run 1 of the three failed: the new Playwright test timed out, but in that run every test was 10 to 100 times slower (a simple create took 25 s) and the host's load average was about 15 from other apps. I did not accept "starved machine" on assumption: the new test then ran 40 times in parallel across 4 workers, 40 of 40 passed, and it passed in every whole-suite stress run.
- The stress run did expose a real fragility in two **older** tests (Stage 5's two "Load more" tests): they assumed the oldest of their ~52 jobs was on page two, but when copies run at the same time other tests' jobs push it to page three. It could not happen in a normal run (those tests run one after another in one worker), but it was still an order-dependence. Fixed with a `loadMoreUntilVisible` helper that clicks "Load more" until the job appears (retrying, no sleeps). 
- **My mistake while verifying that fix:** my first three stress rounds still failed, and I almost concluded the fix was wrong; in fact `docker compose run e2e` uses a pre-built image and I had only rebuilt the frontend, so the old test file was being run. After rebuilding the e2e image: 300 of 300 passed (3 rounds of the whole suite repeated 5 times, 4 workers), where the old code failed every round.

**Mutation check** (each break alone, then restored): history route without the 404 check (3 tests failed), history oldest first (10 failed, since the shared pagination class is used by both lists), history default page of 50 (2 failed), and, on the frontend, an open panel that does not refresh after a status change (the Playwright test failed). All caught.

**Speed:** baseline about 20 s per `make test`; with this work 21, 21 and 22 s (+1 to 2 s), plus one more run at that speed after the mutation checks. Backend tests: 26 (0.27 s); E2E: 20.

**AI mistakes and fixes:** the stale e2e image above; a `C=...; $C up` command that did nothing because zsh does not split a variable into words (noticed from the empty output, redone with `bash -c`).

**Not done yet:** README update for both stretch goals and the new endpoint, and the fresh-clone check; both come next, as requested, after this merge.

**Result:** `make test` passed three times in a row after the stress fix (26 backend + 20 E2E tests, exit 0), and once more on the restored code after the mutation runs.

## 15. README for both stretch goals (and the fresh-clone check)

**Prompt:** part of entry 14: "After that, redo the fresh-clone check once, and update the README so it covers both stretch goals and the new endpoint."

**Produced:** `README.md` now opens by naming the two stretch goals, lists `GET /api/jobs/<id>/history/` in the API summary, describes the history panel and its design in the design decisions (expandable row chosen over a details page because it needs no router library), extends the backend-test description to the history endpoint, replaces the "no stretch goals" limit with what is done and not done, notes the history-ordering caveat and the growing panel, and adds the stress-testing story to the prompt write-up. `PLAN.md` status line updated. Docs only; I ran the fresh-clone check on the final `main` after pushing this, so it covers these files too (result in the entry below).

**Fresh-clone check result** (GitHub clone of `main` at `b0b8c01` into an empty temporary directory, so it includes the README): cold no-cache build of all images succeeded; `make test` twice, 26 backend and 20 E2E tests passing both times, exit 0 (23 s and 20 s, including builds from cache); no containers, volumes or networks left after `make test`; `make up` (published on port 3100 in the throwaway clone only, since the original stack holds 3000): health OK, a job created and changed to RUNNING, its history `['RUNNING', 'PENDING']` with no next cursor, a missing job's history 404, frontend 200; `make stop` and `make clean` succeeded with nothing left over for the clone's project or for `jobdash-test`. Not covered, as before: Linux hardware, and a cold Docker Hub pull. The temporary clone directory is left in place (I did not delete it, to avoid a recursive delete with a computed path).
