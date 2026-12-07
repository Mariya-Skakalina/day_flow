from django.contrib import admin

from .models import RecurrenceSchedule, Task


@admin.register(RecurrenceSchedule)
class RecurrenceScheduleAdmin(admin.ModelAdmin):
    list_display = ["title", "owner", "frequency", "interval", "start_date", "end_date", "is_active"]
    list_filter = ["frequency", "is_active"]
    search_fields = ["title", "owner__username", "owner__email"]


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ["title", "owner", "date", "is_completed", "completed_at", "goal_subtask", "recurrence", "is_cancelled", "updated_at"]
    list_filter = ["date", "is_completed", "is_cancelled"]
    search_fields = ["title", "owner__username", "owner__email"]
