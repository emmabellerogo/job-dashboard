from django.db import connection, transaction
from django.db.models import OuterRef, Subquery
from django.http import JsonResponse
from rest_framework import mixins, status, viewsets
from rest_framework.response import Response

from .models import Job, JobStatus
from .pagination import JobCursorPagination
from .serializers import JobSerializer, StatusUpdateSerializer


def health(request):
    """Liveness check that also proves the app can reach PostgreSQL."""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except Exception:
        return JsonResponse({"status": "error", "database": "unreachable"}, status=503)
    return JsonResponse({"status": "ok", "database": "ok"})


class JobViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """List, create, change the status of, and delete jobs (see API.md)."""

    serializer_class = JobSerializer
    pagination_class = JobCursorPagination
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        # The newest status row for each job, computed inside the same SQL query.
        latest = JobStatus.objects.filter(job=OuterRef("pk")).order_by("-timestamp", "-id")
        return Job.objects.annotate(
            current_status=Subquery(latest.values("status_type")[:1])
        ).order_by("-id")

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        job = serializer.save()
        JobStatus.objects.create(job=job, status_type=JobStatus.StatusType.PENDING)
        # Re-fetch through the queryset so the response includes the new status.
        data = self.get_serializer(self.get_queryset().get(pk=job.pk)).data
        return Response(data, status=status.HTTP_201_CREATED)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        job = self.get_object()
        body = StatusUpdateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        JobStatus.objects.create(job=job, status_type=body.validated_data["status_type"])
        job.save(update_fields=["updated_at"])  # auto_now only fires if listed
        # Re-fetch so the annotation reflects the status we just added.
        return Response(self.get_serializer(self.get_queryset().get(pk=job.pk)).data)
