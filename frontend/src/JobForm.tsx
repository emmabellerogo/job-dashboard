import { useState } from "react";
import type { FormEvent } from "react";

interface Props {
  onCreate: (name: string) => Promise<void>;
  disabled?: boolean; // e.g. while the job list is still loading
}

export default function JobForm({ onCreate, disabled = false }: Props) {
  const [name, setName] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") {
      setValidationError("Name cannot be empty.");
      return;
    }
    setValidationError(null);
    setSubmitting(true);
    try {
      await onCreate(trimmed);
      setName(""); // only clear on success, so a failed create can be retried
    } catch {
      // The parent shows the API error message.
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="job-form">
      <label htmlFor="job-name">Job name</label>
      <input
        id="job-name"
        value={name}
        maxLength={200}
        disabled={disabled}
        onChange={(e) => setName(e.target.value)}
        aria-invalid={validationError !== null}
        aria-describedby={validationError ? "job-name-error" : undefined}
      />
      <button type="submit" className="btn-primary" disabled={submitting || disabled}>
        Create job
      </button>
      {validationError && (
        <p id="job-name-error" className="field-error" role="alert">
          {validationError}
        </p>
      )}
    </form>
  );
}
