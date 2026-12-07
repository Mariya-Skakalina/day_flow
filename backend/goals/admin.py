from django.contrib import admin

from .models import Goal, GoalCompletionEvent, GoalSubtask


class GoalSubtaskInline(admin.TabularInline):
    model = GoalSubtask
    extra = 0
    readonly_fields = ("completed_at", "created_at", "updated_at")


@admin.register(Goal)
class GoalAdmin(admin.ModelAdmin):
    list_display = ("title", "owner", "is_archived", "completed_at", "updated_at")
    list_filter = ("is_archived",)
    search_fields = ("title", "owner__username", "owner__email")
    inlines = (GoalSubtaskInline,)


@admin.register(GoalSubtask)
class GoalSubtaskAdmin(admin.ModelAdmin):
    list_display = ("title", "goal", "is_completed", "completed_at")
    list_filter = ("is_completed",)
    search_fields = ("title", "goal__title", "goal__owner__username")


@admin.register(GoalCompletionEvent)
class GoalCompletionEventAdmin(admin.ModelAdmin):
    list_display = ("goal", "completed_at")
    list_filter = ("completed_at",)
    search_fields = ("goal__title", "goal__owner__username", "goal__owner__email")
    readonly_fields = ("goal", "completed_at")
