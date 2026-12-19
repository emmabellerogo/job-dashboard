from rest_framework.exceptions import ValidationError
from rest_framework.pagination import BasePagination
from rest_framework.response import Response

DEFAULT_LIMIT = 50
HISTORY_DEFAULT_LIMIT = 20
MAX_LIMIT = 100
MAX_ID = 2**63 - 1  # largest value PostgreSQL's bigint can compare against


def parse_whole_number(text, field, message):
    """Turn a query-string value into an int, or raise a 400 keyed by `field`."""
    # isascii() + isdigit() rejects "-1", "+5", " 5", "1.5" and non-ASCII digits.
    # The length check comes first: Python refuses to convert absurdly long digit strings.
    if not (text.isascii() and text.isdigit()) or len(text) > len(str(MAX_ID)) or int(text) > MAX_ID:
        raise ValidationError({field: [message]})
    return int(text)


class JobCursorPagination(BasePagination):
    """Keyset pagination, newest first (see API.md).

    The cursor is the id of the last job on the previous page. A page is the
    `limit` newest jobs with an id below the cursor, so the database jumps
    straight to that spot in the primary-key index instead of counting rows.
    """

    default_limit = DEFAULT_LIMIT

    def paginate_queryset(self, queryset, request, view=None):
        limit = self.default_limit
        if "limit" in request.query_params:
            limit = parse_whole_number(
                request.query_params["limit"], "limit",
                f"limit must be an integer from 1 to {MAX_LIMIT}.",
            )
            if not 1 <= limit <= MAX_LIMIT:
                raise ValidationError({"limit": [f"limit must be an integer from 1 to {MAX_LIMIT}."]})

        if "cursor" in request.query_params:
            cursor = parse_whole_number(
                request.query_params["cursor"], "cursor", "Invalid cursor."
            )
            queryset = queryset.filter(id__lt=cursor)

        # Ask for one extra row: if it exists there is another page (no COUNT needed).
        rows = list(queryset.order_by("-id")[: limit + 1])
        self.has_more = len(rows) > limit
        self.rows = rows[:limit]
        return self.rows

    def get_paginated_response(self, data):
        next_cursor = str(self.rows[-1].id) if self.has_more else None
        return Response({"results": data, "next_cursor": next_cursor})


class StatusHistoryCursorPagination(JobCursorPagination):
    """The same keyset pagination over one job's status rows, with a smaller default page."""

    default_limit = HISTORY_DEFAULT_LIMIT
