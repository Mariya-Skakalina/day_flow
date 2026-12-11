from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from .models import ShoppingItem


class ShoppingItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShoppingItem
        fields = [
            "id", "name", "quantity", "unit", "comment",
            "purchased", "purchased_at", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "purchased_at", "created_at", "updated_at"]
        extra_kwargs = {
            "name": {"error_messages": {"blank": "Введите название товара."}},
            "quantity": {
                "min_value": Decimal("0.001"),
                "error_messages": {
                    "invalid": "Введите корректное количество.",
                    "min_value": "Количество должно быть больше нуля.",
                },
            },
            "unit": {"error_messages": {"invalid_choice": "Выберите единицу измерения из списка."}},
            "comment": {"max_length": 500},
        }

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Введите название товара.")
        return value

    def validate_comment(self, value):
        return value.strip()

    def validate(self, attrs):
        instance = self.instance
        name = attrs.get("name", instance.name if instance else "")
        purchased = attrs.get("purchased", instance.purchased if instance else False)
        if not purchased:
            duplicates = ShoppingItem.objects.filter(
                owner=self.context["request"].user, purchased=False, name__iexact=name,
            )
            if instance:
                duplicates = duplicates.exclude(pk=instance.pk)
            if duplicates.exists():
                raise serializers.ValidationError({"name": f"«{name}» уже в списке покупок."})
        return attrs

    def create(self, validated_data):
        if validated_data.get("purchased"):
            validated_data["purchased_at"] = timezone.now()
        return super().create(validated_data)

    def update(self, instance, validated_data):
        if "purchased" in validated_data and validated_data["purchased"] != instance.purchased:
            validated_data["purchased_at"] = timezone.now() if validated_data["purchased"] else None
        return super().update(instance, validated_data)
