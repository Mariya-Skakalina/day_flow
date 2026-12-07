import uuid
from pathlib import Path

from django.conf import settings
from django.db import models
from django.db.models import F
from django.db.models.functions import Lower


def flashcard_image_path(instance, filename):
    suffix = Path(filename).suffix.lower()
    if suffix == ".jpeg":
        suffix = ".jpg"
    return f"flashcards/{instance.folder.owner_id}/{uuid.uuid4().hex}{suffix}"


class LanguageFolder(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="language_folders")
    name = models.CharField("название", max_length=100)
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("изменено", auto_now=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [models.UniqueConstraint(Lower("name"), F("owner"), name="unique_language_folder_name_ci")]
        verbose_name = "языковая папка"
        verbose_name_plural = "языковые папки"

    def __str__(self):
        return self.name


class LanguageCard(models.Model):
    class Status(models.TextChoices):
        LEARNING = "learning", "Изучаю"
        REVIEW = "review", "Повторяю"
        ARCHIVED = "archived", "Архив"

    folder = models.ForeignKey(LanguageFolder, on_delete=models.CASCADE, related_name="cards")
    term = models.CharField("слово или выражение", max_length=300)
    translation = models.CharField("перевод", max_length=500)
    alternative_translations = models.JSONField("варианты перевода", default=list, blank=True)
    alternative_terms = models.JSONField("варианты написания", default=list, blank=True)
    image = models.ImageField("изображение", upload_to=flashcard_image_path, null=True, blank=True)
    pronunciation = models.CharField("подсказка по произношению", max_length=300, blank=True)
    example = models.TextField("пример употребления", blank=True)
    comment = models.TextField("личный комментарий", blank=True)
    status = models.CharField("статус", max_length=12, choices=Status.choices, default=Status.LEARNING, db_index=True)
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("изменено", auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["folder", "status"], name="flashcard_folder_status_idx")]
        verbose_name = "языковая карточка"
        verbose_name_plural = "языковые карточки"

    def __str__(self):
        return self.term


class TrainingSession(models.Model):
    class Mode(models.TextChoices):
        TO_TARGET = "to_target", "На изучаемый язык"
        TO_RUSSIAN = "to_russian", "На русский язык"
        IMAGE = "image", "По изображению"
        MIXED = "mixed", "Смешанная"

    folder = models.ForeignKey(LanguageFolder, on_delete=models.CASCADE, related_name="training_sessions")
    source_status = models.CharField(max_length=12, choices=LanguageCard.Status.choices)
    mode = models.CharField(max_length=12, choices=Mode.choices)
    card_order = models.JSONField(default=list)
    task_types = models.JSONField(default=list)
    current_index = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class TrainingAnswer(models.Model):
    session = models.ForeignKey(TrainingSession, on_delete=models.CASCADE, related_name="answers")
    card = models.ForeignKey(LanguageCard, on_delete=models.SET_NULL, null=True, blank=True, related_name="training_answers")
    card_term = models.CharField(max_length=300)
    card_translation = models.CharField(max_length=500)
    task_type = models.CharField(max_length=12, choices=TrainingSession.Mode.choices)
    user_answer = models.TextField(blank=True)
    correct_answer = models.TextField()
    is_correct = models.BooleanField(default=False)
    is_skipped = models.BooleanField(default=False)
    answered_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["answered_at", "id"]
        constraints = [models.UniqueConstraint(fields=["session", "card"], condition=models.Q(card__isnull=False), name="unique_answer_per_training_card")]
