import { expect, test as base } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";

interface Fixtures {
  /** Returns a name unique to this test run and registers it for cleanup. */
  jobName: (prefix: string) => string;
}

async function deleteJobsNamed(request: APIRequestContext, names: string[]): Promise<void> {
  const jobs: { id: number; name: string }[] = await (await request.get("/api/jobs/")).json();
  for (const job of jobs.filter((j) => names.includes(j.name))) {
    await request.delete(`/api/jobs/${job.id}/`);
  }
}

/**
 * `test` with a `jobName` fixture. Every test builds its own unique job names, so tests
 * share no data and can run in any order or in parallel. The fixture deletes those jobs
 * afterwards, even when the test fails part-way.
 */
export const test = base.extend<Fixtures>({
  jobName: async ({ request }, use) => {
    const names: string[] = [];
    await use((prefix) => {
      const name = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      names.push(name);
      return name;
    });
    await deleteJobsNamed(request, names);
  },
});

export { expect };

/** The list item for the job with this name. */
export function jobRow(page: Page, name: string) {
  return page.getByRole("listitem").filter({ hasText: name });
}

/** Create a job through the UI form. Waits for the form to be enabled (initial load done). */
export async function createJobInUi(page: Page, name: string): Promise<void> {
  await page.getByLabel("Job name").fill(name);
  await page.getByRole("button", { name: "Create job" }).click();
}

/** Create a job through the API and return its id (for setting up state without the UI). */
export async function createJobViaApi(request: APIRequestContext, name: string): Promise<number> {
  const response = await request.post("/api/jobs/", { data: { name } });
  return (await response.json()).id;
}
