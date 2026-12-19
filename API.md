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
List jobs one page at a time, newest first (`id` descending), using **keyset (cursor) pagination**.

Query parameters (both optional):

| Parameter | Meaning |
| --- | --- |
| `limit` | Page size, an integer from 1 to 100. Default **50**. |
| `cursor` | The `next_cursor` value from the previous response. Omit it for the first page. Pass it back unchanged; it is currently a job `id` written as a string (digits only). |

`200` with:

```json
{
  "results": [Job, ...],
  "next_cursor": "123"
}
```

- `results` holds at most `limit` jobs, in `id` descending order.
- `next_cursor` is the token to pass as `cursor` to get the next page, or **`null` when there are no more jobs** (the end of the list). An empty database returns `{"results": [], "next_cursor": null}`.
- To request the next page: `GET /api/jobs/?cursor=<next_cursor>` (plus the same `limit`, if one was used).
- **How the cursor works:** a page is the `limit` newest jobs whose `id` is **lower than** the cursor (`id < cursor`), still newest first. The cursor job itself is never included. This has two consequences at the edges:
  - A cursor **at or below the oldest job's `id`** (including `0`) returns an empty page: `{"results": [], "next_cursor": null}`.
  - A **very large** cursor (above every existing `id`) returns the whole list from the newest job, exactly as if `cursor` had been omitted. The largest accepted value is 9223372036854775807 (the PostgreSQL `bigint` maximum); anything larger is a `400`.
- Jobs created while someone is paging never shift or duplicate rows on later pages; jobs deleted mid-paging simply disappear.
- There is deliberately **no total count**: counting millions of rows on every request is slow, and the UI does not need it.
- `400` with `{"limit": ["..."]}` if `limit` is not an integer from 1 to 100, or `{"cursor": ["..."]}` if `cursor` is malformed. (Same field-keyed error shape as below.)

### `POST /api/jobs/`
Request: `{"name": "My job"}`. Creates the job and an initial `PENDING` status.
`201` with the `Job` (`status` is `"PENDING"`). `400` if `name` is missing, blank or over 200 characters.

### `PATCH /api/jobs/<id>/`
Request: `{"status_type": "RUNNING"}`. Adds a **new** `JobStatus` row; earlier rows are kept as history.
`200` with the updated `Job`. `400` for a missing or invalid `status_type`. `404` if the job does not exist.

### `GET /api/jobs/<id>/history/`
The status history of one job, **newest first**, one page at a time. It uses the same keyset pagination as the job list, applied to the status rows.

Query parameters (both optional): `limit` (integer 1 to 100, default **20**) and `cursor` (the `next_cursor` of the previous response; pass it back unchanged). A page is the `limit` newest status rows of this job whose `id` is **lower than** the cursor (`id < cursor`). Edge behaviour is the same as the job list: a cursor at or below the oldest status `id` gives an empty page, and a very large cursor gives the whole history from the newest row.

`200` with:

```json
{
  "results": [
    {"id": 7, "status_type": "COMPLETED", "timestamp": "2026-01-01T10:05:00Z"},
    {"id": 4, "status_type": "RUNNING",   "timestamp": "2026-01-01T10:01:00Z"},
    {"id": 1, "status_type": "PENDING",   "timestamp": "2026-01-01T10:00:00Z"}
  ],
  "next_cursor": null
}
```

- Each entry has `id` (the status row), `status_type` (one of the four status values) and `timestamp` (ISO 8601 UTC, when the status was recorded).
- `next_cursor` is `null` when there are no older entries. There is no total count.
- Every job has at least its initial `PENDING` entry, so a job that exists never returns an empty first page.
- The first entry is the job's current status, the same value as `status` in the job object.
- `404` with `{"detail": "..."}` if the job does not exist (including a job that was deleted). `400` with `{"limit": ["..."]}` or `{"cursor": ["..."]}` for bad values, as for the job list.
- Read-only: `POST`, `PATCH`, `PUT` and `DELETE` on this path return `405`.

### `DELETE /api/jobs/<id>/`
Deletes the job and all its `JobStatus` rows. `204` with no body. `404` if the job does not exist.

### `GET /api/health/`
`200` `{"status": "ok", "database": "ok"}`, or `503` if the database is unreachable.

## Errors

DRF validation errors are a JSON object keyed by field, e.g. `{"name": ["This field may not be blank."]}`.
Other errors are `{"detail": "..."}`. The cursor and limit errors on the list endpoint use the same field-keyed shape. Other methods (`PUT`, `GET /api/jobs/<id>/`) return `405`.
