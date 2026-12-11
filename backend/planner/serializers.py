from rest_framework import serializers

from .models import RecurrenceSchedule, Task


class TaskSerializer(serializers.ModelSerializer):
    goal_id = serializers.IntegerField(source="goal_subtask.goal_id", read_only=True, allow_null=True)
    goal_title = serializers.CharField(source="goal_subtask.goal.title", read_only=True, allow_null=True)
    goal_subtask_title = serializers.CharField(source="goal_subtask.title", read_only=True, allow_null=True)
    recurrence_id = serializers.IntegerField(read_only=True, allow_null=True)
    repeat_type = serializers.CharField(source="recurrence.frequency", read_only=True, allow_null=True)
    repeat_interval = serializers.IntegerField(source="recurrence.interval", read_only=True, allow_null=True)
    repeat_weekdays = serializers.ListField(source="recurrence.weekdays", read_only=True, allow_null=True)
    repeat_start_date = serializers.DateField(source="recurrence.start_date", read_only=True, allow_null=True)
    repeat_end_date = serializers.DateField(source="recurrence.end_date", read_only=True, allow_null=True)

    class Meta:
        model = Task
        fields = [
            "id", "title", "date", "is_completed", "completed_at", "goal_subtask_id", "goal_id",
            "goal_title", "goal_subtask_title", "recurrence_id", "repeat_type",
            "repeat_interval", "repeat_weekdays", "repeat_start_date", "repeat_end_date",
            "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "title", "date", "is_completed", "completed_at", "goal_subtask_id", "goal_id",
            "goal_title", "goal_subtask_title", "recurrence_id", "repeat_type",
            "repeat_interval", "repeat_weekdays", "repeat_start_date", "repeat_end_date",
            "created_at", "updated_at",
        ]

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Введите название задачи.")
        return value


class RecurrenceInputSerializer(serializers.Serializer):
    repeat_type = serializers.ChoiceField(
        choices=[("none", "Без повторения"), *RecurrenceSchedule.Frequency.choices],
        default="none",
    )
    repeat_interval = serializers.IntegerField(min_value=1, max_value=365, default=1)
    repeat_weekdays = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6),
        required=False,
        default=list,
        allow_empty=True,
    )
    repeat_end_date = serializers.DateField(required=False, allow_null=True, default=None)

    def validate_repeat_weekdays(self, value):
        return sorted(set(value))

    def validate(self, attrs):
        start_date = self.context.get("start_date")
        if attrs["repeat_type"] == RecurrenceSchedule.Frequency.WEEKDAYS:
            if not attrs["repeat_weekdays"]:
                raise serializers.ValidationError({"repeat_weekdays": "Выберите хотя бы один день недели."})
            if start_date and start_date.weekday() not in attrs["repeat_weekdays"]:
                raise serializers.ValidationError({"repeat_weekdays": "Дата начала должна совпадать с одним из выбранных дней."})
        if attrs["repeat_end_date"] and start_date and attrs["repeat_end_date"] < start_date:
            raise serializers.ValidationError({"repeat_end_date": "Дата окончания не может быть раньше даты начала."})
        return attrs


class TaskCreateSerializer(RecurrenceInputSerializer):
    title = serializers.CharField(max_length=200)
    date = serializers.DateField()

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Введите название задачи.")
        return value

    def validate(self, attrs):
        self.context["start_date"] = attrs.get("date")
        return super().validate(attrs)


class TaskUpdateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200, required=False)
    is_completed = serializers.BooleanField(required=False)
    scope = serializers.ChoiceField(choices=["single", "future"], required=False)
    repeat_type = serializers.ChoiceField(
        choices=[("none", "Без повторения"), *RecurrenceSchedule.Frequency.choices],
        required=False,
    )
    repeat_interval = serializers.IntegerField(min_value=1, max_value=365, required=False)
    repeat_weekdays = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6),
        required=False,
        allow_empty=True,
    )
    repeat_end_date = serializers.DateField(required=False, allow_null=True)

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Введите название задачи.")
        return value


class GoalTaskPlanSerializer(serializers.Serializer):
    subtask_id = serializers.IntegerField(min_value=1)
    date = serializers.DateField()


class GoalTaskPlanBulkSerializer(serializers.Serializer):
    subtask_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
        max_length=200,
        error_messages={
            "empty": "Выберите хотя бы одно задание.",
            "max_length": "Не больше 200 заданий за один раз.",
        },
    )
    date = serializers.DateField()
