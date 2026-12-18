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
