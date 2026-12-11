from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower


class ShoppingItem(models.Model):
    class Unit(models.TextChoices):
        PIECES = "шт.", "шт."
        KILOGRAMS = "кг", "кг"
        GRAMS = "г", "г"
        LITERS = "л", "л"
        MILLILITERS = "мл", "мл"
        PACKAGE = "упаковка", "упаковка"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="shopping_items",
        verbose_name="владелец",
    )
    name = models.CharField("название", max_length=220)
    quantity = models.DecimalField("количество", max_digits=8, decimal_places=3, default=Decimal("1"))
    unit = models.CharField("единица измерения", max_length=20, choices=Unit.choices, default=Unit.PIECES)
    comment = models.TextField("комментарий", blank=True, default="")
    purchased = models.BooleanField("куплено", default=False, db_index=True)
    purchased_at = models.DateTimeField("время покупки", null=True, blank=True)
    created_at = models.DateTimeField("создано", auto_now_add=True)
    updated_at = models.DateTimeField("обновлено", auto_now=True)

    class Meta:
        ordering = ["purchased", "created_at", "id"]
        indexes = [models.Index(fields=["owner", "purchased"], name="shopping_owner_purchased_idx")]
        constraints = [
            models.UniqueConstraint(
                Lower("name"), "owner",
                condition=Q(purchased=False),
                name="unique_shopping_active_per_owner_ci",
            ),
        ]
        verbose_name = "товар списка покупок"
        verbose_name_plural = "товары списка покупок"

    def __str__(self):
        return self.name
