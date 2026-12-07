from rest_framework import serializers

from .models import Goal, GoalSubtask


def clean_title(value, label):
    value = value.strip()
    if not value:
        raise serializers.ValidationError(f"Введите название {label}.")
    return value


class GoalSubtaskSerializer(serializers.ModelSerializer):
    class Meta:
        model = GoalSubtask
        fields = ["id", "title", "is_completed", "completed_at", "created_at", "updated_at"]
        read_only_fields = ["id", "is_completed", "completed_at", "created_at", "updated_at"]

    def validate_title(self, value):
        return clean_title(value, "подзадачи")


class GoalSerializer(serializers.ModelSerializer):
    subtasks = GoalSubtaskSerializer(many=True, read_only=True)
    completed_count = serializers.SerializerMethodField()
    total_count = serializers.SerializerMethodField()
    progress = serializers.SerializerMethodField()

    class Meta:
        model = Goal
        fields = [
            "id", "title", "is_archived", "completed_at", "completed_count",
            "total_count", "progress", "subtasks", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "is_archived", "completed_at", "completed_count", "total_count",
            "progress", "subtasks", "created_at", "updated_at",
        ]

    def validate_title(self, value):
        return clean_title(value, "цели")

    def get_completed_count(self, obj):
        return sum(1 for item in obj.subtasks.all() if item.is_completed)

    def get_total_count(self, obj):
        return len(obj.subtasks.all())

    def get_progress(self, obj):
        total = self.get_total_count(obj)
        if obj.is_archived and total == 0:
            return 100
        return round(self.get_completed_count(obj) * 100 / total) if total else 0


class AvailableSubtaskSerializer(serializers.ModelSerializer):
    goal_id = serializers.IntegerField(read_only=True)
    goal_title = serializers.CharField(source="goal.title", read_only=True)

    class Meta:
        model = GoalSubtask
        fields = ["id", "title", "goal_id", "goal_title"]
