// Mirrors API.md. Keep the two in step.

export const STATUS_TYPES = ["PENDING", "RUNNING", "COMPLETED", "FAILED"] as const;
export type StatusType = (typeof STATUS_TYPES)[number];

export interface Job {
  id: number;
  name: string;
  status: StatusType; // the current status
  created_at: string; // ISO 8601
  updated_at: string; // ISO 8601
}

/** One page of `GET /api/jobs/`. `next_cursor` is null at the end of the list. */
export interface JobPage {
  results: Job[];
  next_cursor: string | null;
}

/** One row of a job's status history (`GET /api/jobs/<id>/history/`). */
export interface StatusEntry {
  id: number;
  status_type: StatusType;
  timestamp: string; // ISO 8601
}

export interface HistoryPage {
  results: StatusEntry[];
  next_cursor: string | null;
}
