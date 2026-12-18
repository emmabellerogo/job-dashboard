import { useEffect, useRef, useState } from "react";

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
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false); // synchronous guard against double clicks
  const generation = useRef(0); // bumped by every initial (re)load and on unmount
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    let cancelled = false; // ignore the result if the component unmounted first
    const gen = ++generation.current; // invalidates any in-flight "load more"
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoading(true);
    listJobs()
      .then((page) => {
        if (cancelled) return;
        setJobs(page.results);
        setNextCursor(page.next_cursor);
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
      generation.current = gen + 1; // also covers unmount
    };
  }, [loadAttempt]);

  async function handleLoadMore() {
    if (nextCursor === null || loadingMoreRef.current) return;
    const gen = generation.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await listJobs(nextCursor);
      if (gen !== generation.current) return; // stale: reloaded or unmounted meanwhile
      // Append, skipping ids already shown (defensive: a duplicate must never render twice).
      // Known limit: rows only accumulate as the user keeps asking for more. Windowed
      // (virtualized) rendering would cap the DOM size; see the performance notes.
      setJobs((prev) => {
        const seen = new Set(prev.map((j) => j.id));
        return [...prev, ...page.results.filter((j) => !seen.has(j.id))];
      });
      setNextCursor(page.next_cursor);
    } catch (e) {
      if (gen !== generation.current) return;
      setError(errorMessage(e)); // keep shown jobs and the cursor so the user can retry
    } finally {
      if (gen === generation.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }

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
    <main className="card">
      <header className="app-header">
        <h1>Job Dashboard</h1>
        <p className="subtitle">Create jobs, track their status and keep your queue tidy.</p>
      </header>
      {/* Disabled until the first load settles, so a new job cannot be overwritten by it. */}
      <JobForm onCreate={handleCreate} disabled={loading} />
      {(error || loadFailed) && (
        <div className="banner">
          <p role="alert">{error}</p>
          {loadFailed && (
            <button type="button" className="btn-secondary" onClick={() => setLoadAttempt((n) => n + 1)}>
              Retry loading jobs
            </button>
          )}
        </div>
      )}
      {loading ? (
        <p role="status" className="state state-loading">
          <span className="spinner" aria-hidden="true" />
          Loading jobs…
        </p>
      ) : loadFailed ? null : jobs.length === 0 && nextCursor === null ? (
        <div role="status" className="state">
          <strong>No jobs yet</strong>
          <span>Create your first job above to get started.</span>
        </div>
      ) : (
        <>
          {/* The list can be empty while older pages remain (every loaded row was deleted). */}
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
          {nextCursor !== null ? (
            <div className="load-more">
              <button type="button" className="btn-secondary" disabled={loadingMore} onClick={handleLoadMore}>
                {loadingMore ? "Loading more…" : "Load more"}
              </button>
            </div>
          ) : (
            <p role="status" className="end-of-list">
              You've reached the end of the list.
            </p>
          )}
        </>
      )}
    </main>
  );
}
