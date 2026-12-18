import { expect, test } from "@playwright/test";

import { createJobInUi, deleteJobsNamed, uniqueName } from "./helpers";

test("creating a job shows it in the list with the PENDING status", async ({ page, request }) => {
  const name = uniqueName("e2e-create");

  await page.goto("/");
  await createJobInUi(page, name);

  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(row.getByText("PENDING", { exact: true }).first()).toBeVisible();
  await expect(row.getByLabel(`Set status for ${name}`)).toHaveValue("PENDING");
  await expect(page.getByLabel("Job name")).toHaveValue(""); // form cleared

  await deleteJobsNamed(request, name);
});
