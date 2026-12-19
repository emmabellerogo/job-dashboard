from rest_framework import serializers

from .models import Job, JobStatus


class JobSerializer(serializers.ModelSerializer):
    # Read from the `current_status` annotation added in the view's queryset,
    # so listing jobs costs one query instead of one per job.
    status = serializers.CharField(source="current_status", read_only=True)

    class Meta:
        model = Job
        fields = ["id", "name", "status", "created_at", "updated_at"]
        read_only_fields = ["id", "created_at", "updated_at"]


class StatusUpdateSerializer(serializers.Serializer):
    status_type = serializers.ChoiceField(choices=JobStatus.StatusType.choices)


class StatusEntrySerializer(serializers.ModelSerializer):
    """One row of a job's status history."""

    class Meta:
        model = JobStatus
        fields = ["id", "status_type", "timestamp"]
        read_only_fields = fields
