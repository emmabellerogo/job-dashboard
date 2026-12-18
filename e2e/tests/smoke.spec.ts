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

test("jobs API: create, list, change status, delete", async ({ request }) => {
  // Unique name so the test is repeatable and ignores other jobs in the database.
  const name = `smoke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const created = await request.post("/api/jobs/", { data: { name } });
  expect(created.status()).toBe(201);
  const job = await created.json();
  expect(job).toMatchObject({ name, status: "PENDING" });

  const listed = await (await request.get("/api/jobs/")).json();
  expect(listed.find((j: { id: number }) => j.id === job.id)).toMatchObject({ name, status: "PENDING" });

  const patched = await request.patch(`/api/jobs/${job.id}/`, { data: { status_type: "RUNNING" } });
  expect(patched.status()).toBe(200);
  expect((await patched.json()).status).toBe("RUNNING");

  const relisted = await (await request.get("/api/jobs/")).json();
  expect(relisted.find((j: { id: number }) => j.id === job.id).status).toBe("RUNNING");

  expect((await request.delete(`/api/jobs/${job.id}/`)).status()).toBe(204);
  const afterDelete = await (await request.get("/api/jobs/")).json();
  expect(afterDelete.some((j: { id: number }) => j.id === job.id)).toBe(false);
  expect((await request.delete(`/api/jobs/${job.id}/`)).status()).toBe(404);
});

test("jobs API rejects bad input", async ({ request }) => {
  expect((await request.post("/api/jobs/", { data: { name: "   " } })).status()).toBe(400);
  expect((await request.post("/api/jobs/", { data: {} })).status()).toBe(400);

  const job = await (await request.post("/api/jobs/", { data: { name: `bad-input-${Date.now()}` } })).json();
  const bad = await request.patch(`/api/jobs/${job.id}/`, { data: { status_type: "NOPE" } });
  expect(bad.status()).toBe(400);
  expect((await request.patch("/api/jobs/999999999/", { data: { status_type: "FAILED" } })).status()).toBe(404);

  await request.delete(`/api/jobs/${job.id}/`);
});
