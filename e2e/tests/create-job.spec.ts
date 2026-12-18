import { expect, test } from "@playwright/test";

test("creating a job shows it in the list with the PENDING status", async ({ page, request }) => {
  // Unique name so the test is repeatable and ignores other jobs in the database.
  const name = `e2e-create-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  await page.goto("/");
  await page.getByLabel("Job name").fill(name);
  await page.getByRole("button", { name: "Create job" }).click();

  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(row.getByText("PENDING", { exact: true }).first()).toBeVisible();
  await expect(row.getByLabel(`Set status for ${name}`)).toHaveValue("PENDING");
  await expect(page.getByLabel("Job name")).toHaveValue(""); // form cleared

  // Clean up through the API so the test leaves nothing behind.
  const jobs: { id: number; name: string }[] = await (await request.get("/api/jobs/")).json();
  const created = jobs.find((j) => j.name === name);
  if (created) await request.delete(`/api/jobs/${created.id}/`);
});
