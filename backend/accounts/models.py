from django.contrib.auth.models import AbstractUser, UserManager
from django.db import models
from django.db.models.functions import Lower


class DayFlowUserManager(UserManager):
    def _create_user(self, username, email, password, **extra_fields):
        email = self.normalize_email(email).lower()
        if not email:
            raise ValueError("Email is required")
        extra_fields.setdefault("status", User.Status.PENDING)
        return super()._create_user(username, email, password, **extra_fields)

    def create_superuser(self, username, email=None, password=None, **extra_fields):
        extra_fields.setdefault("status", User.Status.APPROVED)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        return super().create_superuser(username, email, password, **extra_fields)


class User(AbstractUser):
    class Status(models.TextChoices):
        PENDING = "pending", "Ожидает одобрения"
        APPROVED = "approved", "Одобрен"
        REJECTED = "rejected", "Отклонён"
        BLOCKED = "blocked", "Заблокирован"

    class CompletionMarkerStyle(models.TextChoices):
        SQUARE = "square", "Квадрат"
        CIRCLE = "circle", "Круг"
        HEART = "heart", "Сердечко"
        STAR = "star", "Звёздочка"
        FLOWER = "flower", "Цветочек"
        LEAF = "leaf", "Листочек"
        SUN = "sun", "Солнышко"
        MOON = "moon", "Полумесяц"
        BUTTERFLY = "butterfly", "Бабочка"
        SNOWFLAKE = "snowflake", "Снежинка"
        CLOUD = "cloud", "Облачко"
        RANDOM_DAILY = "random_daily", "Случайный стиль дня"

    email = models.EmailField("email", unique=True)
    status = models.CharField(
        "статус",
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    completion_marker_style = models.CharField(
        "форма отметки выполнения",
        max_length=20,
        choices=CompletionMarkerStyle.choices,
        default=CompletionMarkerStyle.SQUARE,
    )

    objects = DayFlowUserManager()

    class Meta:
        constraints = [
            models.UniqueConstraint(Lower("email"), name="unique_user_email_ci"),
        ]

    def __str__(self):
        return self.email
