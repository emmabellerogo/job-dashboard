import { useState } from "react";

import JobHistory from "./JobHistory";
import { STATUS_TYPES } from "./types";
import type { Job, StatusType } from "./types";

interface Props {
  job: Job;
  busy: boolean;
  onStatusChange: (job: Job, status: StatusType) => void;
  onDelete: (job: Job) => void;
}

export default function JobRow({ job, busy, onStatusChange, onDelete }: Props) {
  const [showHistory, setShowHistory] = useState(false);

  return (
    <li className="job-row">
      <div className="job-main">
        <span className="job-name">{job.name}</span>
        <time className="job-date" dateTime={job.created_at}>
          Created {new Date(job.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
        </time>
      </div>
      <div className="job-controls">
        <span data-testid="status-badge" className={`badge badge-${job.status.toLowerCase()}`}>{job.status}</span>
        <select
          aria-label={`Set status for ${job.name}`}
          value={job.status}
          disabled={busy}
          onChange={(e) => onStatusChange(job, e.target.value as StatusType)}
        >
          {STATUS_TYPES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn-secondary btn-history"
          aria-expanded={showHistory}
          aria-controls={`history-${job.id}`}
          aria-label={`History for ${job.name}`}
          onClick={() => setShowHistory((open) => !open)}
        >
          History
        </button>
        <button
          type="button"
          className="btn-delete"
          disabled={busy}
          onClick={() => onDelete(job)}
          aria-label={`Delete ${job.name}`}
        >
          Delete
        </button>
      </div>
      {showHistory && <JobHistory job={job} />}
    </li>
  );
}
