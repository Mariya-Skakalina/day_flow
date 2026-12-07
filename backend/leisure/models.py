import uuid
from pathlib import Path

from django.conf import settings
from django.db import models
from django.db.models import F
from django.db.models.functions import Lower


def leisure_cover_path(instance, filename):
    suffix = Path(filename).suffix.lower()
    if suffix == ".jpeg":
        suffix = ".jpg"
    return f"leisure/{instance.owner_id}/{uuid.uuid4().hex}{suffix}"


class LeisureTag(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="leisure_tags")
    name = models.CharField("название", max_length=50)
    created_at = models.DateTimeField("создано", auto_now_add=True)

    class Meta:
        ordering = [Lower("name"), "id"]
        constraints = [
            models.UniqueConstraint(Lower("name"), F("owner"), name="unique_leisure_tag_per_owner_ci"),
        ]
        verbose_name = "тег отдыха"
        verbose_name_plural = "теги отдыха"

    def __str__(self):
        return self.name


class LeisureItem(models.Model):
    class Format(models.TextChoices):
        DRAMA = "drama", "Дорама"
        VERTICAL = "vertical", "Вертикалка"
        SERIES = "series", "Сериал"
        MOVIE = "movie", "Фильм"
        ANIME = "anime", "Аниме"
        OTHER = "other", "Другое"

    class Status(models.TextChoices):
        UNWATCHED = "unwatched", "Не просмотрено"
        PLANNED = "planned", "В планах"
        WATCHING = "watching", "Смотрю"
        WATCHED = "watched", "Просмотрено"
        DROPPED = "dropped", "Брошено"
        AWAITING = "awaiting", "Ожидаю продолжения"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="leisure_items")
    title = models.CharField("название", max_length=220)
    alternative_names = models.JSONField("альтернативные названия", default=list, blank=True)
    cover = models.ImageField("обложка", upload_to=leisure_cover_path, null=True, blank=True)
    format = models.CharField("формат", max_length=16, choices=Format.choices, blank=True)
    country = models.CharField("страна", max_length=100, blank=True)
    release_year = models.PositiveSmallIntegerField("год выхода", null=True, blank=True)
    description = models.TextField("описание", blank=True)
    status = models.CharField("статус просмотра", max_length=16, choices=Status.choices, default=Status.UNWATCHED, db_index=True)
    total_episodes = models.PositiveIntegerField("количество серий", null=True, blank=True)
    current_episode = models.PositiveIntegerField("текущая серия", null=True, blank=True)
    rating = models.PositiveSmallIntegerField("личная оценка", null=True, blank=True, db_index=True)
    watch_links = models.JSONField("ссылки на просмотр", default=list, blank=True)
    tags = models.ManyToManyField(LeisureTag, blank=True, related_name="items")
    comment = models.TextField("личный комментарий", blank=True)
    is_favorite = models.BooleanField("в избранном", default=False, db_index=True)
    created_at = models.DateTimeField("добавлено", auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField("изменено", auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["owner", "status", "created_at"], name="leisure_owner_status_idx"),
            models.Index(fields=["owner", "is_favorite"], name="leisure_owner_fav_idx"),
        ]
        verbose_name = "произведение для отдыха"
        verbose_name_plural = "произведения для отдыха"

    def __str__(self):
        return self.title
