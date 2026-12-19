import { useEffect, useRef, useState } from "react";

import { listHistory } from "./api";
import type { Job, StatusEntry } from "./types";

interface Props {
  job: Job;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });
}

/**
 * The status history of one job, newest first, one page at a time. It is only mounted while
 * the row is expanded, so closed rows cost nothing. It reloads from the first page whenever
 * the job changes (`job.updated_at` moves on every status change).
 */
export default function JobHistory({ job }: Props) {
  const [entries, setEntries] = useState<StatusEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0); // bump to retry the first page
  const generation = useRef(0); // bumped on every reload and on unmount: stale results are ignored
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    const gen = ++generation.current;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoading(true);
    listHistory(job.id)
      .then((page) => {
        if (gen !== generation.current) return;
        setEntries(page.results);
        setNextCursor(page.next_cursor);
        setError(null);
      })
      .catch((e) => gen === generation.current && setError(describe(e)))
      .finally(() => gen === generation.current && setLoading(false));
    return () => {
      generation.current = gen + 1;
    };
  }, [job.id, job.updated_at, attempt]);

  async function handleLoadOlder() {
    if (nextCursor === null || loadingMoreRef.current) return;
    const gen = generation.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await listHistory(job.id, nextCursor);
      if (gen !== generation.current) return;
      setEntries((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...page.results.filter((e) => !seen.has(e.id))];
      });
      setNextCursor(page.next_cursor);
    } catch (e) {
      if (gen === generation.current) setError(describe(e)); // keep what is shown; the button retries
    } finally {
      if (gen === generation.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }

  const firstLoadFailed = error !== null && entries.length === 0;

  return (
    <div className="history-panel" id={`history-${job.id}`}>
      {error && (
        <div className="history-error" role="alert">
          <span>{error}</span>
          {firstLoadFailed && (
            <button type="button" className="btn-secondary" onClick={() => setAttempt((n) => n + 1)}>
              Retry loading history
            </button>
          )}
        </div>
      )}
      {loading && entries.length === 0 ? (
        <p role="status" className="history-note">
          Loading history…
        </p>
      ) : (
        entries.length > 0 && (
          <ol className="history-list" aria-label={`Status history for ${job.name}`}>
            {entries.map((entry) => (
              <li key={entry.id} className="history-entry">
                <span className={`badge badge-${entry.status_type.toLowerCase()}`}>{entry.status_type}</span>
                <time dateTime={entry.timestamp}>{formatTime(entry.timestamp)}</time>
              </li>
            ))}
          </ol>
        )
      )}
      {nextCursor !== null && (
        <button type="button" className="btn-secondary" disabled={loadingMore} onClick={handleLoadOlder}>
          {loadingMore ? "Loading older changes…" : "Show older changes"}
        </button>
      )}
    </div>
  );
}
