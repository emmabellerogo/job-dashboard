# API contract

Base path `/api/`, JSON in and out, no authentication. Trailing slashes are required.
Through the frontend container, nginx proxies `/api/` to Django, so the browser uses one origin.

## Status values

`status_type` must be exactly one of: `PENDING`, `RUNNING`, `COMPLETED`, `FAILED`.
Any other value returns `400`.

## Job object (all responses)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | integer | |
| `name` | string | 1 to 200 characters, not blank |
| `status` | string | Current status: the `status_type` of the newest `JobStatus` |
| `created_at` | string | ISO 8601 UTC |
| `updated_at` | string | ISO 8601 UTC; changes on every save, including a status change |

## Endpoints

### `GET /api/jobs/`
List jobs, newest first (`id` descending). No pagination yet (added in Stage 5).
`200` with `[Job, ...]`.

### `POST /api/jobs/`
Request: `{"name": "My job"}`. Creates the job and an initial `PENDING` status.
`201` with the `Job` (`status` is `"PENDING"`). `400` if `name` is missing, blank or over 200 characters.

### `PATCH /api/jobs/<id>/`
Request: `{"status_type": "RUNNING"}`. Adds a **new** `JobStatus` row; earlier rows are kept as history.
`200` with the updated `Job`. `400` for a missing or invalid `status_type`. `404` if the job does not exist.

### `DELETE /api/jobs/<id>/`
Deletes the job and all its `JobStatus` rows. `204` with no body. `404` if the job does not exist.

### `GET /api/health/`
`200` `{"status": "ok", "database": "ok"}`, or `503` if the database is unreachable.

## Errors

DRF validation errors are a JSON object keyed by field, e.g. `{"name": ["This field may not be blank."]}`.
Other errors are `{"detail": "..."}`. Other methods (`PUT`, `GET /api/jobs/<id>/`) return `405`.
