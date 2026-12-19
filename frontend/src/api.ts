import type { HistoryPage, Job, JobPage, StatusType } from "./types";

/** A failed API call, carrying a message that is safe to show to the user. */
export class ApiError extends Error {
  /** HTTP status, or null when no response arrived (network failure). */
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.status = status;
  }
}

const BASE = "/api/jobs/";

/**
 * Turn an error response body into one readable sentence. API.md defines two shapes:
 * `{"detail": "..."}` and `{"field": ["message", ...]}`.
 */
function describeErrorBody(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const record = body as Record<string, unknown>;
  if (typeof record.detail === "string") return record.detail;

  const parts: string[] = [];
  for (const [field, messages] of Object.entries(record)) {
    const text = Array.isArray(messages) ? messages.join(" ") : String(messages);
    // DRF reports errors not tied to one field under "non_field_errors".
    parts.push(field === "non_field_errors" ? text : `${field}: ${text}`);
  }
  return parts.length > 0 ? parts.join("; ") : null;
}

async function request<T>(action: string, url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError(`Could not ${action}: the server is unreachable.`);
  }

  if (response.status === 204) return undefined as T;

  // The body may not be JSON (e.g. an HTML error page from a proxy).
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = describeErrorBody(body);
    throw new ApiError(
      detail ? `Could not ${action}: ${detail}` : `Could not ${action} (server error ${response.status}).`,
      response.status,
    );
  }
  if (body === null) {
    throw new ApiError(`Could not ${action}: the server sent an unreadable response.`, response.status);
  }
  return body as T;
}

/** Fetch one page (default size). Omit `cursor` for the first page. */
export function listJobs(cursor?: string): Promise<JobPage> {
  const url = cursor === undefined ? BASE : `${BASE}?cursor=${encodeURIComponent(cursor)}`;
  return request<JobPage>("load jobs", url);
}

/** One page of a job's status history, newest first. Omit `cursor` for the first page. */
export function listHistory(jobId: number, cursor?: string): Promise<HistoryPage> {
  const query = cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`;
  return request<HistoryPage>("load the history", `${BASE}${jobId}/history/${query}`);
}

export function createJob(name: string): Promise<Job> {
  return request<Job>("create the job", BASE, { method: "POST", body: JSON.stringify({ name }) });
}

export function updateJobStatus(id: number, statusType: StatusType): Promise<Job> {
  return request<Job>("update the status", `${BASE}${id}/`, {
    method: "PATCH",
    body: JSON.stringify({ status_type: statusType }),
  });
}

export function deleteJob(id: number): Promise<void> {
  return request<void>("delete the job", `${BASE}${id}/`, { method: "DELETE" });
}
