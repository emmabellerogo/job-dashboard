import { useEffect, useState } from "react";

import { ApiError, createJob, deleteJob, listJobs, updateJobStatus } from "./api";
import JobForm from "./JobForm";
import JobRow from "./JobRow";
import type { Job, StatusType } from "./types";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0); // bump to retry the initial load
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    let cancelled = false; // ignore the result if the component unmounted first
    setLoading(true);
    listJobs()
      .then((loaded) => {
        if (cancelled) return;
        setJobs(loaded);
        setLoadFailed(false);
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setLoadFailed(true);
        setError(errorMessage(e));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  function setBusy(id: number, busy: boolean) {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function removeJob(id: number) {
    setJobs((prev) => prev.filter((j) => j.id !== id));
  }

  // A 404 means the job is already gone (e.g. deleted in another tab): drop the stale row.
  function handleRowError(e: unknown, job: Job) {
    if (e instanceof ApiError && e.status === 404) removeJob(job.id);
    setError(errorMessage(e));
  }

  // Throws on failure so the form knows not to clear itself.
  async function handleCreate(name: string) {
    setError(null);
    try {
      const job = await createJob(name);
      setJobs((prev) => [job, ...prev]); // the API lists newest first
    } catch (e) {
      setError(errorMessage(e));
      throw e;
    }
  }

  async function handleStatusChange(job: Job, status: StatusType) {
    setError(null);
    setBusy(job.id, true);
    try {
      const updated = await updateJobStatus(job.id, status);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
    } catch (e) {
      handleRowError(e, job);
    } finally {
      setBusy(job.id, false);
    }
  }

  async function handleDelete(job: Job) {
    setError(null);
    setBusy(job.id, true);
    try {
      await deleteJob(job.id);
      removeJob(job.id);
    } catch (e) {
      handleRowError(e, job);
    } finally {
      setBusy(job.id, false);
    }
  }

  return (
    <main>
      <h1>Job Dashboard</h1>
      {/* Disabled until the first load settles, so a new job cannot be overwritten by it. */}
      <JobForm onCreate={handleCreate} disabled={loading} />
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Loading jobs…</p>
      ) : loadFailed ? (
        <button type="button" onClick={() => setLoadAttempt((n) => n + 1)}>
          Retry loading jobs
        </button>
      ) : jobs.length === 0 ? (
        <p role="status">No jobs yet. Create one above.</p>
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
