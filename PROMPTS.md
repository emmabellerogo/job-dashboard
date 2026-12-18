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
