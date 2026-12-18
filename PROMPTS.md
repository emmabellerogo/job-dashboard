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
