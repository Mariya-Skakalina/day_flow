from django.conf import settings
from django.db import models
from django.db.models import Q


class RecurrenceSchedule(models.Model):
    class Frequency(models.TextChoices):
        DAILY = "daily", "Каждый день"
        WEEKDAYS = "weekdays", "По дням недели"
        WEEKLY = "weekly", "Каждую неделю"
        MONTHLY = "monthly", "Каждый месяц"
        INTERVAL_DAYS = "interval_days", "Каждые N дней"
        INTERVAL_WEEKS = "interval_weeks", "Каждые N недель"
        INTERVAL_MONTHS = "interval_months", "Каждые N месяцев"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="task_recurrences",
        verbose_name="владелец",
    )
    title = models.CharField("название", max_length=200)
    frequency = models.CharField("повторение", max_length=24, choices=Frequency.choices)
    interval = models.PositiveSmallIntegerField("интервал", default=1)
    weekdays = models.JSONField("дни недели", default=list, blank=True)
    start_date = models.DateField("дата начала", db_index=True)
    end_date = models.DateField("дата окончания", null=True, blank=True, db_index=True)
    is_active = models.BooleanField("активно", default=True)
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("обновлено", auto_now=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["owner", "start_date", "end_date"], name="planner_recur_range_idx")]
        verbose_name = "расписание повторения"
        verbose_name_plural = "расписания повторения"

    def __str__(self):
        return self.title


class Task(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="day_tasks",
        verbose_name="владелец",
    )
    title = models.CharField("название", max_length=200)
    date = models.DateField("дата", db_index=True)
    is_completed = models.BooleanField("выполнено", default=False)
    completed_at = models.DateTimeField("фактически выполнено", null=True, blank=True, db_index=True)
    recurrence = models.ForeignKey(
        RecurrenceSchedule,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="instances",
        verbose_name="расписание повторения",
    )
    is_cancelled = models.BooleanField("исключено из расписания", default=False)
    goal_subtask = models.ForeignKey(
        "goals.GoalSubtask",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="day_entries",
        verbose_name="подзадача цели",
    )
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("обновлено", auto_now=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["owner", "date"], name="planner_owner_date_idx")]
        constraints = [
            models.UniqueConstraint(
                fields=["goal_subtask", "date"],
                condition=Q(goal_subtask__isnull=False),
                name="unique_goal_subtask_per_date",
            ),
            models.UniqueConstraint(
                fields=["recurrence", "date"],
                condition=Q(recurrence__isnull=False),
                name="unique_recurrence_instance_per_date",
            ),
        ]
        verbose_name = "задача дня"
        verbose_name_plural = "задачи дня"

    def __str__(self):
        return self.title
