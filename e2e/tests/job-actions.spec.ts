import { createJobInUi, createJobViaApi, expect, jobRow, test } from "./fixtures";

test("changing a job's status updates the row", async ({ page, jobName }) => {
  const name = jobName("e2e-status");
  await page.goto("/");
  await createJobInUi(page, name);

  const row = jobRow(page, name);
  await row.getByLabel(`Set status for ${name}`).selectOption("RUNNING");

  await expect(row.getByTestId("status-badge")).toHaveText("RUNNING");
  await expect(row.getByLabel(`Set status for ${name}`)).toHaveValue("RUNNING");

  // The change was saved on the server, not just shown: it survives a reload.
  await page.reload();
  await expect(jobRow(page, name).getByTestId("status-badge")).toHaveText("RUNNING");
});

test("deleting a job removes it from the list", async ({ page, jobName }) => {
  const name = jobName("e2e-delete");
  await page.goto("/");
  await createJobInUi(page, name);

  await expect(jobRow(page, name)).toBeVisible();
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  await expect(jobRow(page, name)).toHaveCount(0);

  await page.reload();
  await expect(page.getByLabel("Job name")).toBeEnabled(); // initial load finished
  await expect(jobRow(page, name)).toHaveCount(0);
});

test("an empty name is rejected without calling the API", async ({ page }) => {
  let createCalls = 0;
  await page.route("**/api/jobs/", (route) => {
    if (route.request().method() === "POST") createCalls += 1;
    return route.continue();
  });
  await page.goto("/");

  await page.getByLabel("Job name").fill("   "); // auto-waits until the initial load enables the form
  await page.getByRole("button", { name: "Create job" }).click();

  await expect(page.getByRole("alert")).toHaveText("Name cannot be empty.");
  expect(createCalls).toBe(0);
});

test("a failed create shows the API error and keeps the typed name", async ({ page, jobName }) => {
  const name = jobName("e2e-fail");
  await page.route("**/api/jobs/", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 400, json: { name: ["This field may not be blank."] } })
      : route.continue(),
  );
  await page.goto("/");
  await createJobInUi(page, name);

  await expect(page.getByRole("alert")).toHaveText("Could not create the job: name: This field may not be blank.");
  await expect(page.getByLabel("Job name")).toHaveValue(name);
});

test("a failed list load shows an error and a retry that recovers", async ({ page }) => {
  let fail = true;
  await page.route("**/api/jobs/", (route) =>
    fail && route.request().method() === "GET"
      ? route.fulfill({ status: 503, body: "<html>bad gateway</html>" })
      : route.continue(),
  );
  await page.goto("/");

  await expect(page.getByRole("alert")).toHaveText("Could not load jobs (server error 503).");
  await expect(page.getByText("No jobs yet")).toHaveCount(0);

  fail = false;
  await page.getByRole("button", { name: "Retry loading jobs" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByLabel("Job name")).toBeEnabled();
});

// The job disappears on the server (e.g. deleted in another tab) while this page still shows it.
test("changing the status of a job that no longer exists shows an error and drops the row", async ({
  page,
  request,
  jobName,
}) => {
  const name = jobName("e2e-gone-status");
  const id = await createJobViaApi(request, name);
  await page.goto("/");
  await expect(jobRow(page, name)).toBeVisible();

  await request.delete(`/api/jobs/${id}/`);
  await jobRow(page, name).getByLabel(`Set status for ${name}`).selectOption("RUNNING");

  await expect(page.getByRole("alert")).toContainText("Could not update the status");
  await expect(jobRow(page, name)).toHaveCount(0);
});

test("deleting a job that no longer exists shows an error and drops the row", async ({ page, request, jobName }) => {
  const name = jobName("e2e-gone-delete");
  const id = await createJobViaApi(request, name);
  await page.goto("/");
  await expect(jobRow(page, name)).toBeVisible();

  await request.delete(`/api/jobs/${id}/`);
  await page.getByRole("button", { name: `Delete ${name}` }).click();

  await expect(page.getByRole("alert")).toContainText("Could not delete the job");
  await expect(jobRow(page, name)).toHaveCount(0);
});

// Regression test for the create/load race: the form must stay disabled until the first load
// finishes, so a job created early cannot be overwritten by the late list response.
test("the form is disabled until the initial load finishes, then both old and new jobs show", async ({
  page,
  request,
  jobName,
}) => {
  const existing = jobName("e2e-race-existing");
  const created = jobName("e2e-race-new");
  await createJobViaApi(request, existing);

  // Hold the list response until the test releases it: deterministic, no sleeping.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/jobs/", async (route) => {
    if (route.request().method() === "GET") await gate;
    await route.continue();
  });
  await page.goto("/");

  await expect(page.getByRole("status")).toHaveText("Loading jobs…");
  await expect(page.getByLabel("Job name")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Create job" })).toBeDisabled();

  release();
  await expect(page.getByLabel("Job name")).toBeEnabled();
  await createJobInUi(page, created);

  await expect(jobRow(page, existing)).toBeVisible();
  await expect(jobRow(page, created)).toBeVisible();
});

// More jobs than one page (50) exist, so the UI must offer "Load more" and append the next page.
test("Load more fetches the next page and appends it", async ({ page, request, jobName }) => {
  const prefix = jobName("e2e-page");
  const names = Array.from({ length: 52 }, (_, i) => `${prefix}-${String(i).padStart(2, "0")}`);
  // Create in order, so the first name has the lowest id and sorts last (newest first).
  for (const name of names) await createJobViaApi(request, name);
  const oldest = names[0];
  const newest = names[names.length - 1];

  await page.goto("/");
  await expect(jobRow(page, newest)).toBeVisible();
  // Page one holds the 50 newest jobs, so our oldest job is not shown yet...
  await expect(page.getByRole("listitem")).toHaveCount(50);
  await expect(jobRow(page, oldest)).toHaveCount(0);

  await page.getByRole("button", { name: "Load more" }).click();

  // ...and appears once the next page is loaded. The first page's rows are still there.
  await expect(jobRow(page, oldest)).toBeVisible();
  await expect(jobRow(page, newest)).toBeVisible();
  // Every job we created is shown exactly once: nothing skipped, nothing repeated.
  for (const name of names) await expect(jobRow(page, name)).toHaveCount(1);
});

test("a failed Load more shows an error, keeps the loaded jobs, and can be retried", async ({ page, request, jobName }) => {
  const prefix = jobName("e2e-page-err");
  const oldest = `${prefix}-0`;
  for (let i = 0; i < 51; i++) await createJobViaApi(request, `${prefix}-${i}`);

  // Fail the first "next page" request only; the first page and the retry go through.
  let failNext = true;
  await page.route("**/api/jobs/?cursor=*", (route) => {
    if (failNext) {
      failNext = false;
      return route.fulfill({ status: 500, body: "boom" });
    }
    return route.continue();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByRole("alert")).toHaveText("Could not load jobs (server error 500).");
  await expect(page.getByRole("listitem")).toHaveCount(50); // what was loaded stays

  await page.getByRole("button", { name: "Load more" }).click();
  await expect(jobRow(page, oldest)).toBeVisible(); // the retried page was appended
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the end of the list is shown when there is no next page", async ({ page }) => {
  const job = { id: 1, name: "only-job", status: "PENDING", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
  await page.route("**/api/jobs/", (route) =>
    route.request().method() === "GET" ? route.fulfill({ json: { results: [job], next_cursor: null } }) : route.continue(),
  );
  await page.goto("/");

  await expect(jobRow(page, "only-job")).toBeVisible();
  await expect(page.getByText("You've reached the end of the list.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
});

test("emptying the loaded page keeps Load more available instead of the empty state", async ({ page }) => {
  const job = { id: 7, name: "last-on-page", status: "PENDING", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
  await page.route("**/api/jobs/**", (route) => {
    const method = route.request().method();
    if (method === "GET") return route.fulfill({ json: { results: [job], next_cursor: "7" } });
    if (method === "DELETE") return route.fulfill({ status: 204 });
    return route.continue();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Delete last-on-page" }).click();

  await expect(jobRow(page, "last-on-page")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Load more" })).toBeVisible();
  await expect(page.getByText("No jobs yet")).toHaveCount(0);
});
