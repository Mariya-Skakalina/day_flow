import uuid
from pathlib import Path

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Lower


def note_image_path(instance, filename):
    suffix = Path(filename).suffix.lower()
    if suffix == ".jpeg":
        suffix = ".jpg"
    return f"notes/{instance.owner_id}/{uuid.uuid4().hex}{suffix}"


class NoteTag(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="note_tags")
    name = models.CharField("название", max_length=40)
    created_at = models.DateTimeField("создано", auto_now_add=True)

    class Meta:
        ordering = [Lower("name")]
        constraints = [
            models.UniqueConstraint(Lower("name"), F("owner"), name="unique_note_tag_per_owner_ci"),
        ]
        verbose_name = "тег заметки"
        verbose_name_plural = "теги заметок"

    def __str__(self):
        return self.name


class NoteFolder(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="note_folders")
    name = models.CharField("название", max_length=100)
    parent = models.ForeignKey("self", on_delete=models.CASCADE, null=True, blank=True, related_name="children")
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("изменено", auto_now=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.UniqueConstraint(Lower("name"), F("owner"), condition=Q(parent__isnull=True), name="unique_root_note_folder_ci"),
            models.UniqueConstraint(Lower("name"), F("owner"), F("parent"), condition=Q(parent__isnull=False), name="unique_child_note_folder_ci"),
        ]
        verbose_name = "папка заметок"
        verbose_name_plural = "папки заметок"

    def __str__(self):
        return self.name


class Note(models.Model):
    class State(models.TextChoices):
        ACTIVE = "active", "Активная"
        ARCHIVED = "archived", "В архиве"
        TRASHED = "trashed", "В корзине"

    class Color(models.TextChoices):
        PAPER = "paper", "Молочный"
        LILAC = "lilac", "Сиреневый"
        PINK = "pink", "Розовый"
        OLIVE = "olive", "Оливковый"
        PEACH = "peach", "Персиковый"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notes")
    folder = models.ForeignKey(NoteFolder, on_delete=models.SET_NULL, null=True, blank=True, related_name="notes")
    title = models.CharField("заголовок", max_length=200, blank=True)
    content = models.TextField("содержимое", blank=True)
    plain_text = models.TextField("текст для поиска", blank=True, editable=False)
    color = models.CharField("цвет", max_length=12, choices=Color.choices, default=Color.PAPER)
    is_pinned = models.BooleanField("закреплена", default=False)
    state = models.CharField("состояние", max_length=12, choices=State.choices, default=State.ACTIVE, db_index=True)
    tags = models.ManyToManyField(NoteTag, blank=True, related_name="notes")
    deleted_at = models.DateTimeField("перемещено в корзину", null=True, blank=True)
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("изменено", auto_now=True, db_index=True)

    class Meta:
        ordering = ["-is_pinned", "-updated_at", "-id"]
        indexes = [models.Index(fields=["owner", "state", "updated_at"], name="notes_owner_state_updated_idx")]
        verbose_name = "заметка"
        verbose_name_plural = "заметки"

    def __str__(self):
        return self.title or "Без названия"


class NoteImage(models.Model):
    note = models.ForeignKey(Note, on_delete=models.CASCADE, related_name="images")
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="note_images")
    image = models.ImageField("изображение", upload_to=note_image_path)
    created_at = models.DateTimeField("загружено", auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name = "изображение заметки"
        verbose_name_plural = "изображения заметок"
