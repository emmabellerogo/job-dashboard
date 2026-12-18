import { createJobInUi, expect, jobRow, test } from "./fixtures";

test("creating a job shows it in the list with the PENDING status", async ({ page, jobName }) => {
  const name = jobName("e2e-create");

  await page.goto("/");
  await createJobInUi(page, name);

  const row = jobRow(page, name);
  await expect(row).toBeVisible();
  await expect(row.getByTestId("status-badge")).toHaveText("PENDING");
  await expect(row.getByLabel(`Set status for ${name}`)).toHaveValue("PENDING");
  await expect(page.getByLabel("Job name")).toHaveValue(""); // form cleared
});
