import { expect, test as base } from "@playwright/test";
import type { APIRequestContext, Locator, Page } from "@playwright/test";

interface Fixtures {
  /** Returns a name unique to this test run and registers it for cleanup. */
  jobName: (prefix: string) => string;
}

interface JobPage {
  results: { id: number; name: string }[];
  next_cursor: string | null;
}

/** Delete every job whose name is in `names`, walking the paginated list until all are found. */
async function deleteJobsNamed(request: APIRequestContext, names: string[]): Promise<void> {
  const remaining = new Set(names);
  let cursor: string | null = null;
  while (remaining.size > 0) {
    const url: string = cursor === null ? "/api/jobs/?limit=100" : `/api/jobs/?limit=100&cursor=${cursor}`;
    const page: JobPage = await (await request.get(url)).json();
    for (const job of page.results) {
      if (remaining.delete(job.name)) await request.delete(`/api/jobs/${job.id}/`);
    }
    if (page.next_cursor === null) break;
    cursor = page.next_cursor;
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

/**
 * Click "Load more" until `target` is on screen. The tests share one database, so other tests'
 * jobs can interleave with ours and push `target` past the second page; this does not assume
 * which page it is on. Retries (no fixed sleeps) until it appears or the timeout passes.
 */
export async function loadMoreUntilVisible(page: Page, target: Locator): Promise<void> {
  await expect(async () => {
    if ((await target.count()) === 0) {
      // While a page is loading the button is named "Loading more…", so this waits for it.
      await page.getByRole("button", { name: "Load more", exact: true }).click({ timeout: 1_000 });
    }
    await expect(target).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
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
