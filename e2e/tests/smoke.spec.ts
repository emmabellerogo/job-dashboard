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

interface ApiJob {
  id: number;
  name: string;
  status: string;
}
interface ApiPage {
  results: ApiJob[];
  next_cursor: string | null;
}

test("jobs API: create, list, change status, delete", async ({ request }) => {
  // Unique name so the test is repeatable and ignores other jobs in the database.
  const name = `smoke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const created = await request.post("/api/jobs/", { data: { name } });
  expect(created.status()).toBe(201);
  const job = await created.json();
  expect(job).toMatchObject({ name, status: "PENDING" });

  // Newest first, so a job created just now is on the first page.
  const listed: ApiPage = await (await request.get("/api/jobs/?limit=100")).json();
  expect(listed.results.find((j) => j.id === job.id)).toMatchObject({ name, status: "PENDING" });

  const patched = await request.patch(`/api/jobs/${job.id}/`, { data: { status_type: "RUNNING" } });
  expect(patched.status()).toBe(200);
  expect((await patched.json()).status).toBe("RUNNING");

  const relisted: ApiPage = await (await request.get("/api/jobs/?limit=100")).json();
  expect(relisted.results.find((j) => j.id === job.id)?.status).toBe("RUNNING");

  expect((await request.delete(`/api/jobs/${job.id}/`)).status()).toBe(204);
  const afterDelete: ApiPage = await (await request.get("/api/jobs/?limit=100")).json();
  expect(afterDelete.results.some((j) => j.id === job.id)).toBe(false);
  expect((await request.delete(`/api/jobs/${job.id}/`)).status()).toBe(404);
});

test("jobs API paginates with a cursor, newest first, without gaps or repeats", async ({ request }) => {
  const prefix = `smoke-page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const ids: number[] = [];
  for (let i = 0; i < 5; i++) {
    ids.push((await (await request.post("/api/jobs/", { data: { name: `${prefix}-${i}` } })).json()).id);
  }

  try {
    const first: ApiPage = await (await request.get("/api/jobs/?limit=2")).json();
    expect(first.results).toHaveLength(2);
    expect(first.next_cursor).toBe(String(first.results[1].id));
    expect(first.results[0].id).toBeGreaterThan(first.results[1].id);

    // The next page holds only older jobs than the cursor.
    const second: ApiPage = await (await request.get(`/api/jobs/?limit=2&cursor=${first.next_cursor}`)).json();
    expect(second.results.length).toBeGreaterThan(0);
    for (const j of second.results) expect(j.id).toBeLessThan(Number(first.next_cursor));

    // Walking every page from the start finds each of our jobs exactly once, in descending order.
    const seen: number[] = [];
    let cursor: string | null = null;
    do {
      const url: string = cursor === null ? "/api/jobs/?limit=100" : `/api/jobs/?limit=100&cursor=${cursor}`;
      const page: ApiPage = await (await request.get(url)).json();
      seen.push(...page.results.map((j) => j.id));
      cursor = page.next_cursor;
    } while (cursor !== null);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual([...seen].sort((x, y) => y - x));
    expect(ids.every((id) => seen.includes(id))).toBe(true);
  } finally {
    for (const id of ids) await request.delete(`/api/jobs/${id}/`);
  }
});

test("jobs API rejects a bad limit or cursor", async ({ request }) => {
  for (const limit of ["0", "101", "abc", "", "9".repeat(4000)]) {
    const response = await request.get(`/api/jobs/?limit=${limit}`);
    expect(response.status(), `limit=${limit.slice(0, 20)}`).toBe(400);
    expect(Object.keys(await response.json())).toEqual(["limit"]);
  }
  const hugeNumber = "9".repeat(4000); // longer than any bigint; must still be a clean 400, not a crash
  for (const cursor of ["abc", "-1", "", hugeNumber]) {
    const response = await request.get(`/api/jobs/?cursor=${cursor}`);
    expect(response.status(), `cursor=${cursor.slice(0, 20)}`).toBe(400);
    expect(Object.keys(await response.json())).toEqual(["cursor"]);
  }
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
