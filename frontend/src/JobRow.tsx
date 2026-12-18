import { STATUS_TYPES } from "./types";
import type { Job, StatusType } from "./types";

interface Props {
  job: Job;
  busy: boolean;
  onStatusChange: (job: Job, status: StatusType) => void;
  onDelete: (job: Job) => void;
}

export default function JobRow({ job, busy, onStatusChange, onDelete }: Props) {
  return (
    <li className="job-row">
      <span className="job-name">{job.name}</span>
      <span className={`badge badge-${job.status.toLowerCase()}`}>{job.status}</span>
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
      <button type="button" disabled={busy} onClick={() => onDelete(job)} aria-label={`Delete ${job.name}`}>
        Delete
      </button>
    </li>
  );
}
