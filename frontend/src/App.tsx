import { useEffect, useState } from "react";

import { createJob, deleteJob, listJobs, updateJobStatus } from "./api";
import JobForm from "./JobForm";
import JobRow from "./JobRow";
import type { Job, StatusType } from "./types";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    let cancelled = false; // ignore the result if the component unmounted first
    listJobs()
      .then((loaded) => !cancelled && setJobs(loaded))
      .catch((e) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  function setBusy(id: number, busy: boolean) {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  // Throws on failure so the form knows not to clear itself.
  async function handleCreate(name: string) {
    try {
      const job = await createJob(name);
      setJobs((prev) => [job, ...prev]); // the API lists newest first
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
      throw e;
    }
  }

  async function handleStatusChange(job: Job, status: StatusType) {
    setBusy(job.id, true);
    try {
      const updated = await updateJobStatus(job.id, status);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(job.id, false);
    }
  }

  async function handleDelete(job: Job) {
    setBusy(job.id, true);
    try {
      await deleteJob(job.id);
      setJobs((prev) => prev.filter((j) => j.id !== job.id));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(job.id, false);
    }
  }

  return (
    <main>
      <h1>Job Dashboard</h1>
      <JobForm onCreate={handleCreate} />
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p>Loading jobs…</p>
      ) : jobs.length === 0 ? (
        <p>No jobs yet. Create one above.</p>
      ) : (
        <ul className="job-list">
          {jobs.map((job) => (
            <JobRow
              key={job.id}
              job={job}
              busy={busyIds.has(job.id)}
              onStatusChange={handleStatusChange}
              onDelete={handleDelete}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
