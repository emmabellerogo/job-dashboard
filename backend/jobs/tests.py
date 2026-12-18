"""Backend tests. Run with `python manage.py test` (make test does this in Docker).

They call the real HTTP endpoints through DRF's test client against PostgreSQL. Django
runs each test inside a transaction that is rolled back, so tests share no data.
"""

from rest_framework.test import APITestCase

from .models import Job, JobStatus

LIST_URL = "/api/jobs/"


def detail_url(job_id):
    return f"/api/jobs/{job_id}/"


def seed_jobs(count):
    """Create `count` jobs, each with a PENDING status. Returns their ids, oldest first."""
    Job.objects.bulk_create([Job(name=f"job-{i}") for i in range(count)])
    ids = list(Job.objects.order_by("id").values_list("id", flat=True))
    JobStatus.objects.bulk_create(
        [JobStatus(job_id=job_id, status_type=JobStatus.StatusType.PENDING) for job_id in ids]
    )
    return ids


class StatusHistoryTests(APITestCase):
    def test_changing_status_adds_a_row_and_keeps_the_history(self):
        job = self.client.post(LIST_URL, {"name": "history"}, format="json").json()

        for status_type in ("RUNNING", "COMPLETED"):
            response = self.client.patch(detail_url(job["id"]), {"status_type": status_type}, format="json")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["status"], status_type)

        history = JobStatus.objects.filter(job_id=job["id"]).order_by("id")
        self.assertEqual(
            [s.status_type for s in history],
            ["PENDING", "RUNNING", "COMPLETED"],  # nothing was overwritten
        )
        listed = self.client.get(LIST_URL).json()["results"]
        self.assertEqual(listed[0]["status"], "COMPLETED")  # the current status is the newest row

    def test_changing_status_updates_updated_at(self):
        job = self.client.post(LIST_URL, {"name": "touched"}, format="json").json()
        updated = self.client.patch(detail_url(job["id"]), {"status_type": "FAILED"}, format="json").json()
        self.assertGreater(updated["updated_at"], job["updated_at"])


class DeleteTests(APITestCase):
    def test_deleting_a_job_deletes_its_statuses_and_only_its_statuses(self):
        doomed = self.client.post(LIST_URL, {"name": "doomed"}, format="json").json()
        kept = self.client.post(LIST_URL, {"name": "kept"}, format="json").json()
        self.client.patch(detail_url(doomed["id"]), {"status_type": "RUNNING"}, format="json")
        self.assertEqual(JobStatus.objects.filter(job_id=doomed["id"]).count(), 2)

        response = self.client.delete(detail_url(doomed["id"]))

        self.assertEqual(response.status_code, 204)
        self.assertFalse(Job.objects.filter(id=doomed["id"]).exists())
        self.assertEqual(JobStatus.objects.filter(job_id=doomed["id"]).count(), 0)
        self.assertEqual(JobStatus.objects.filter(job_id=kept["id"]).count(), 1)  # untouched
        self.assertEqual(self.client.delete(detail_url(doomed["id"])).status_code, 404)


class QueryCountTests(APITestCase):
    def test_a_list_page_takes_one_sql_query(self):
        ids = seed_jobs(60)
        for job_id in ids[::2]:  # give half of the jobs a longer history
            for status_type in ("RUNNING", "COMPLETED"):
                JobStatus.objects.create(job_id=job_id, status_type=status_type)

        with self.assertNumQueries(1):  # 50 jobs, each with its latest status, in one query
            first = self.client.get(LIST_URL).json()
        self.assertEqual(len(first["results"]), 50)

        with self.assertNumQueries(1):
            second = self.client.get(LIST_URL, {"cursor": first["next_cursor"]}).json()
        self.assertEqual(len(second["results"]), 10)

    def test_the_status_in_the_list_is_the_newest_one(self):
        (job_id,) = seed_jobs(1)
        JobStatus.objects.create(job_id=job_id, status_type="RUNNING")
        JobStatus.objects.create(job_id=job_id, status_type="FAILED")
        self.assertEqual(self.client.get(LIST_URL).json()["results"][0]["status"], "FAILED")


class PaginationTests(APITestCase):
    def ids_of(self, page):
        return [job["id"] for job in page["results"]]

    def test_first_page_is_the_50_newest_jobs_with_a_cursor(self):
        ids = seed_jobs(120)
        page = self.client.get(LIST_URL).json()

        self.assertEqual(self.ids_of(page), ids[::-1][:50])  # newest first, default size 50
        self.assertEqual(page["next_cursor"], str(page["results"][-1]["id"]))

    def test_last_page_is_short_and_has_no_cursor(self):
        seed_jobs(120)
        first = self.client.get(LIST_URL, {"limit": 100}).json()
        last = self.client.get(LIST_URL, {"limit": 100, "cursor": first["next_cursor"]}).json()

        self.assertEqual(len(first["results"]), 100)
        self.assertEqual(len(last["results"]), 20)
        self.assertIsNone(last["next_cursor"])

    def test_page_that_exactly_uses_up_the_jobs_has_no_cursor(self):
        ids = seed_jobs(5)
        exact = self.client.get(LIST_URL, {"limit": 5}).json()
        short = self.client.get(LIST_URL, {"limit": 4}).json()

        self.assertEqual(len(exact["results"]), 5)
        self.assertIsNone(exact["next_cursor"])  # nothing is left, so no phantom next page
        self.assertEqual(short["next_cursor"], str(ids[::-1][3]))

    def test_cursor_past_the_end_gives_an_empty_page(self):
        ids = seed_jobs(3)
        # Jobs are listed newest first, so "past the end" means at or below the oldest id.
        for cursor in (str(ids[0]), "0"):
            with self.subTest(cursor=cursor):
                page = self.client.get(LIST_URL, {"cursor": cursor}).json()
                self.assertEqual(page, {"results": [], "next_cursor": None})

    def test_cursor_above_every_id_gives_the_whole_list(self):
        ids = seed_jobs(3)  # "everything older than id 10**18" is every job
        page = self.client.get(LIST_URL, {"cursor": str(10**18)}).json()
        self.assertEqual(self.ids_of(page), ids[::-1])

    def test_empty_database_gives_an_empty_page(self):
        self.assertEqual(self.client.get(LIST_URL).json(), {"results": [], "next_cursor": None})

    def test_walking_every_page_returns_each_job_once_newest_first(self):
        ids = seed_jobs(30)
        seen, cursor = [], None
        while True:
            params = {"limit": 7} if cursor is None else {"limit": 7, "cursor": cursor}
            page = self.client.get(LIST_URL, params).json()
            seen += self.ids_of(page)
            cursor = page["next_cursor"]
            if cursor is None:
                break
        self.assertEqual(seen, ids[::-1])


class InvalidPaginationParameterTests(APITestCase):
    def assert_400_for(self, field, values):
        for value in values:
            with self.subTest(**{field: value[:20]}):
                response = self.client.get(LIST_URL, {field: value})
                self.assertEqual(response.status_code, 400)
                self.assertEqual(list(response.json()), [field])  # error is keyed by the bad field

    def test_bad_limit_values_return_400(self):
        self.assert_400_for("limit", ["0", "101", "abc", "", "-1", "1.5", "9" * 4000])

    def test_bad_cursor_values_return_400(self):
        # Includes a number larger than PostgreSQL's bigint, and one far too long to convert.
        self.assert_400_for("cursor", ["abc", "-1", "", "1.5", "9" * 19, "9" * 4000])
