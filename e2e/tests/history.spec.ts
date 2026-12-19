import { createJobInUi, expect, jobRow, test } from "./fixtures";

test("the history shows each status change, newest first, and updates live", async ({ page, jobName }) => {
  const name = jobName("e2e-history");
  await page.goto("/");
  await createJobInUi(page, name);

  const row = jobRow(page, name);
  await row.getByRole("button", { name: `History for ${name}` }).click();
  const entries = row.getByRole("list", { name: `Status history for ${name}` }).getByRole("listitem");

  // A new job starts with its initial PENDING entry.
  await expect(entries).toHaveText([/^PENDING/]);

  // Changing the status while the history is open adds an entry on top; the old one is kept.
  await row.getByLabel(`Set status for ${name}`).selectOption("RUNNING");
  await expect(entries).toHaveText([/^RUNNING/, /^PENDING/]);

  await row.getByLabel(`Set status for ${name}`).selectOption("COMPLETED");
  await expect(entries).toHaveText([/^COMPLETED/, /^RUNNING/, /^PENDING/]);

  // Each entry carries the time of the change.
  await expect(row.getByRole("list", { name: `Status history for ${name}` }).locator("time")).toHaveCount(3);

  // The toggle closes the panel again.
  await row.getByRole("button", { name: `History for ${name}` }).click();
  await expect(entries).toHaveCount(0);
});
