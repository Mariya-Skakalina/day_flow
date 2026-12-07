from rest_framework import serializers

from .models import Habit


class HabitSerializer(serializers.ModelSerializer):
    completed = serializers.SerializerMethodField()

    class Meta:
        model = Habit
        fields = ["id", "title", "completed", "created_at", "updated_at"]
        read_only_fields = ["id", "completed", "created_at", "updated_at"]

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Введите название привычки.")
        return value

    def get_completed(self, obj):
        selected_date = self.context.get("selected_date")
        if selected_date is None:
            return False
        prefetched = getattr(obj, "selected_completions", None)
        if prefetched is not None:
            return bool(prefetched)
        return obj.completions.filter(date=selected_date).exists()
