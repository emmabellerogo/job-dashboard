import { expect, test } from "@playwright/test";

import { createJobInUi, deleteJobsNamed, uniqueName } from "./helpers";

test("changing a job's status updates the row", async ({ page, request }) => {
  const name = uniqueName("e2e-status");
  await page.goto("/");
  await createJobInUi(page, name);

  const row = page.getByRole("listitem").filter({ hasText: name });
  await row.getByLabel(`Set status for ${name}`).selectOption("RUNNING");

  await expect(row.getByLabel(`Set status for ${name}`)).toHaveValue("RUNNING");
  await expect(row.getByText("RUNNING", { exact: true }).first()).toBeVisible();

  // The change was saved on the server, not just shown: it survives a reload.
  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: name }).getByLabel(`Set status for ${name}`)).toHaveValue(
    "RUNNING",
  );

  await deleteJobsNamed(request, name);
});

test("deleting a job removes it from the list", async ({ page }) => {
  const name = uniqueName("e2e-delete");
  await page.goto("/");
  await createJobInUi(page, name);

  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toBeVisible();
  await page.getByRole("button", { name: `Delete ${name}` }).click();

  await expect(row).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Job name")).toBeEnabled(); // page finished loading
  await expect(page.getByRole("listitem").filter({ hasText: name })).toHaveCount(0);
});

test("an empty name is rejected without calling the API", async ({ page }) => {
  let createCalls = 0;
  await page.route("**/api/jobs/", (route) => {
    if (route.request().method() === "POST") createCalls += 1;
    return route.continue();
  });
  await page.goto("/");
  await expect(page.getByLabel("Job name")).toBeEnabled();

  await page.getByLabel("Job name").fill("   ");
  await page.getByRole("button", { name: "Create job" }).click();

  await expect(page.getByRole("alert")).toHaveText("Name cannot be empty.");
  expect(createCalls).toBe(0);
});

test("a failed create shows the API error and keeps the typed name", async ({ page }) => {
  const name = uniqueName("e2e-fail");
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
    fail && route.request().method() === "GET" ? route.fulfill({ status: 503, body: "<html>bad gateway</html>" }) : route.continue(),
  );
  await page.goto("/");

  await expect(page.getByRole("alert")).toHaveText("Could not load jobs (server error 503).");
  await expect(page.getByText("No jobs yet")).toHaveCount(0);

  fail = false;
  await page.getByRole("button", { name: "Retry loading jobs" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByLabel("Job name")).toBeEnabled();
});
