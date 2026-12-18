import { expect, test } from "@playwright/test";

test("frontend serves the built app", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Job Dashboard" })).toBeVisible();
});

test("API is reachable through the frontend and connected to the database", async ({ request }) => {
  const response = await request.get("/api/health/");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", database: "ok" });
});
