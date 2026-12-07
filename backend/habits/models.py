from django.conf import settings
from django.db import models


class Habit(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="habits",
        verbose_name="владелец",
    )
    title = models.CharField("название", max_length=120)
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("обновлено", auto_now=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name = "привычка"
        verbose_name_plural = "привычки"

    def __str__(self):
        return self.title


class HabitCompletion(models.Model):
    habit = models.ForeignKey(
        Habit,
        on_delete=models.CASCADE,
        related_name="completions",
        verbose_name="привычка",
    )
    date = models.DateField("дата", db_index=True)
    created_at = models.DateTimeField("отмечено", auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["habit", "date"], name="unique_habit_completion_date"),
        ]
        ordering = ["date", "id"]
        verbose_name = "отметка привычки"
        verbose_name_plural = "отметки привычек"

    def __str__(self):
        return f"{self.habit}: {self.date}"
