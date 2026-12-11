from django.conf import settings
from django.db import models


class Goal(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="goals",
        verbose_name="владелец",
    )
    title = models.CharField("название", max_length=200)
    is_archived = models.BooleanField("в архиве", default=False, db_index=True)
    completed_at = models.DateTimeField("завершено", null=True, blank=True)
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("обновлено", auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]
        indexes = [models.Index(fields=["owner", "is_archived"], name="goals_owner_archive_idx")]
        verbose_name = "цель"
        verbose_name_plural = "цели"

    def __str__(self):
        return self.title


class GoalSubtask(models.Model):
    goal = models.ForeignKey(
        Goal,
        on_delete=models.CASCADE,
        related_name="subtasks",
        verbose_name="цель",
    )
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="children",
        verbose_name="родительская группа",
    )
    title = models.CharField("название", max_length=200)
    is_group = models.BooleanField("группа", default=False)
    position = models.PositiveIntegerField("позиция", default=0)
    is_completed = models.BooleanField("выполнено", default=False, db_index=True)
    completed_at = models.DateTimeField("фактически выполнено", null=True, blank=True)
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("обновлено", auto_now=True)

    class Meta:
        ordering = ["position", "created_at", "id"]
        indexes = [models.Index(fields=["goal", "parent"], name="goals_subtask_parent_idx")]
        verbose_name = "подзадача цели"
        verbose_name_plural = "подзадачи целей"

    def __str__(self):
        return self.title


class GoalCompletionEvent(models.Model):
    goal = models.ForeignKey(
        Goal,
        on_delete=models.CASCADE,
        related_name="completion_events",
        verbose_name="цель",
    )
    completed_at = models.DateTimeField("завершено", db_index=True)

    class Meta:
        ordering = ["-completed_at", "-id"]
        indexes = [models.Index(fields=["goal", "completed_at"], name="goals_completion_idx")]
        verbose_name = "завершение цели"
        verbose_name_plural = "завершения целей"

    def __str__(self):
        return f"{self.goal}: {self.completed_at}"
