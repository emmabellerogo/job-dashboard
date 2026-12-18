import type { APIRequestContext, Page } from "@playwright/test";

/** A name unique to this run, so tests are repeatable and ignore other jobs. */
export function uniqueName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Create a job through the UI form. */
export async function createJobInUi(page: Page, name: string): Promise<void> {
  await page.getByLabel("Job name").fill(name);
  await page.getByRole("button", { name: "Create job" }).click();
}

/** Delete any job with this name through the API (cleanup; ignores missing jobs). */
export async function deleteJobsNamed(request: APIRequestContext, name: string): Promise<void> {
  const jobs: { id: number; name: string }[] = await (await request.get("/api/jobs/")).json();
  for (const job of jobs.filter((j) => j.name === name)) {
    await request.delete(`/api/jobs/${job.id}/`);
  }
}
