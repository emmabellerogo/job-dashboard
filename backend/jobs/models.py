from django.db import models


class Job(models.Model):
    name = models.CharField(max_length=200)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name


class JobStatus(models.Model):
    class StatusType(models.TextChoices):
        PENDING = "PENDING"
        RUNNING = "RUNNING"
        COMPLETED = "COMPLETED"
        FAILED = "FAILED"

    job = models.ForeignKey(Job, on_delete=models.CASCADE, related_name="statuses")
    status_type = models.CharField(max_length=20, choices=StatusType.choices)
    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        # Lets Postgres find "the newest status of this job" without scanning.
        indexes = [models.Index(fields=["job", "-timestamp", "-id"])]

    def __str__(self):
        return f"{self.job_id}: {self.status_type}"
