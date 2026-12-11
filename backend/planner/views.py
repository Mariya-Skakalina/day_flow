from datetime import date

from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_date
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from goals.models import GoalSubtask
from goals.services import complete_subtask

from .models import RecurrenceSchedule, Task
from .recurrence import RecurrenceValues, materialize_instances, split_schedule
from .serializers import (
    GoalTaskPlanBulkSerializer,
    GoalTaskPlanSerializer,
    RecurrenceInputSerializer,
    TaskCreateSerializer,
    TaskSerializer,
    TaskUpdateSerializer,
)


def requested_date(request):
    raw_date = request.query_params.get("date")
    value = parse_date(raw_date or "")
    if value is None:
        raise ValidationError({"date": "Укажите дату в формате ГГГГ-ММ-ДД."})
    return value


def task_queryset(owner):
    return Task.objects.filter(owner=owner, is_cancelled=False).select_related("goal_subtask__goal", "recurrence")


def recurrence_values(validated):
    return RecurrenceValues(
        frequency=validated["repeat_type"],
        interval=validated["repeat_interval"],
        weekdays=validated["repeat_weekdays"],
        end_date=validated["repeat_end_date"],
    )


class TaskListCreateView(APIView):
    def get(self, request):
        selected = requested_date(request)
        materialize_instances(owner=request.user, start=selected, end=selected)
        return Response(TaskSerializer(task_queryset(request.user).filter(date=selected), many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = TaskCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        title = values["title"]
        selected = values["date"]
        schedule = None
        if values["repeat_type"] != "none":
            schedule = RecurrenceSchedule.objects.create(
                owner=request.user,
                title=title,
                frequency=values["repeat_type"],
                interval=values["repeat_interval"],
                weekdays=values["repeat_weekdays"],
                start_date=selected,
                end_date=values["repeat_end_date"],
            )
        task = Task.objects.create(owner=request.user, title=title, date=selected, recurrence=schedule)
        return Response(TaskSerializer(task).data, status=status.HTTP_201_CREATED)


class TaskDetailView(APIView):
    def get_object(self, request, pk):
        return get_object_or_404(task_queryset(request.user), pk=pk)

    def get(self, request, pk):
        return Response(TaskSerializer(self.get_object(request, pk)).data)

    @transaction.atomic
    def patch(self, request, pk):
        task = self.get_object(request, pk)
        if task.goal_subtask_id:
            if "title" in request.data:
                raise ValidationError({"title": "Название связанной подзадачи редактируется в разделе «Цели»."})
            if request.data.get("is_completed") is not True:
                raise ValidationError({"is_completed": "Связанную подзадачу можно только завершить."})
            result = complete_subtask(subtask_id=task.goal_subtask_id, owner=request.user)
            refreshed = task_queryset(request.user).get(pk=task.pk)
            data = dict(TaskSerializer(refreshed).data)
            data.update({"celebration": result.celebration, "affected_dates": result.affected_dates})
            return Response(data)

        locked = get_object_or_404(Task.objects.select_for_update(), pk=task.pk, owner=request.user)
        update = TaskUpdateSerializer(data=request.data)
        update.is_valid(raise_exception=True)
        values = update.validated_data
        schedule_fields = {"repeat_type", "repeat_interval", "repeat_weekdays", "repeat_end_date"}
        changes_schedule = bool(schedule_fields.intersection(values))
        scope = values.get("scope", "single")
        title = values.get("title", locked.title)

        if locked.recurrence_id and scope == "future" and ("title" in values or changes_schedule):
            schedule = locked.recurrence
            repeat_payload = {
                "repeat_type": values.get("repeat_type", schedule.frequency),
                "repeat_interval": values.get("repeat_interval", schedule.interval),
                "repeat_weekdays": values.get("repeat_weekdays", schedule.weekdays),
                "repeat_end_date": values.get("repeat_end_date", schedule.end_date),
            }
            repeat = RecurrenceInputSerializer(data=repeat_payload, context={"start_date": locked.date})
            repeat.is_valid(raise_exception=True)
            parsed = repeat.validated_data
            locked = split_schedule(
                task=locked,
                title=title,
                values=None if parsed["repeat_type"] == "none" else recurrence_values(parsed),
            )
        elif changes_schedule and not locked.recurrence_id:
            repeat_payload = {
                "repeat_type": values.get("repeat_type", "none"),
                "repeat_interval": values.get("repeat_interval", 1),
                "repeat_weekdays": values.get("repeat_weekdays", []),
                "repeat_end_date": values.get("repeat_end_date"),
            }
            repeat = RecurrenceInputSerializer(data=repeat_payload, context={"start_date": locked.date})
            repeat.is_valid(raise_exception=True)
            parsed = repeat.validated_data
            if parsed["repeat_type"] != "none":
                locked.recurrence = RecurrenceSchedule.objects.create(
                    owner=request.user,
                    title=title,
                    frequency=parsed["repeat_type"],
                    interval=parsed["repeat_interval"],
                    weekdays=parsed["repeat_weekdays"],
                    start_date=locked.date,
                    end_date=parsed["repeat_end_date"],
                )
        elif changes_schedule and scope != "future":
            raise ValidationError({"scope": "Расписание можно изменить только для этой и всех будущих задач."})

        was_completed = locked.is_completed
        if "title" in values and not (locked.recurrence_id and scope == "future"):
            locked.title = title
        if "is_completed" in values:
            locked.is_completed = values["is_completed"]
            locked.completed_at = timezone.now() if locked.is_completed else None
        locked.save()
        data = dict(TaskSerializer(locked).data)
        completed_now = not was_completed and locked.is_completed
        data.update({
            "celebration": "task" if completed_now else None,
            "affected_dates": [locked.date.isoformat()] if completed_now else [],
        })
        return Response(data)

    @transaction.atomic
    def delete(self, request, pk):
        task = self.get_object(request, pk)
        if not task.recurrence_id:
            task.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        scope = request.query_params.get("scope", "single")
        if scope not in {"single", "future"}:
            raise ValidationError({"scope": "Выберите single или future."})
        if scope == "single":
            task.is_cancelled = True
            task.save(update_fields=["is_cancelled", "updated_at"])
        else:
            schedule = RecurrenceSchedule.objects.select_for_update().get(pk=task.recurrence_id, owner=request.user)
            schedule.end_date = task.date - date.resolution
            if schedule.end_date < schedule.start_date:
                schedule.is_active = False
            schedule.save(update_fields=["end_date", "is_active", "updated_at"])
            Task.objects.filter(recurrence=schedule, date__gte=task.date).update(is_cancelled=True)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PlanGoalSubtaskView(APIView):
    @transaction.atomic
    def post(self, request):
        serializer = GoalTaskPlanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        subtask = get_object_or_404(
            GoalSubtask.objects.select_for_update().select_related("goal"),
            pk=serializer.validated_data["subtask_id"],
            goal__owner=request.user,
            goal__is_archived=False,
            is_completed=False,
            is_group=False,
        )
        try:
            task = Task.objects.create(
                owner=request.user,
                goal_subtask=subtask,
                title=subtask.title,
                date=serializer.validated_data["date"],
            )
        except IntegrityError as error:
            raise ValidationError({"detail": "Эта подзадача уже добавлена на выбранную дату."}) from error
        return Response(TaskSerializer(task).data, status=status.HTTP_201_CREATED)


class PlanGoalSubtaskBulkView(APIView):
    @transaction.atomic
    def post(self, request):
        serializer = GoalTaskPlanBulkSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ids = list(dict.fromkeys(serializer.validated_data["subtask_ids"]))
        selected_date = serializer.validated_data["date"]
        subtasks = list(
            GoalSubtask.objects.select_for_update().filter(
                pk__in=ids,
                goal__owner=request.user,
                goal__is_archived=False,
                is_completed=False,
                is_group=False,
            )
        )
        if len(subtasks) != len(ids):
            raise ValidationError({"subtask_ids": "Некоторые задания недоступны для планирования."})
        existing = list(Task.objects.filter(goal_subtask__in=ids, date=selected_date))
        planned_ids = {task.goal_subtask_id for task in existing}
        existing_pks = {task.pk for task in existing}
        Task.objects.bulk_create(
            [
                Task(owner=request.user, goal_subtask=subtask, title=subtask.title, date=selected_date)
                for subtask in subtasks if subtask.pk not in planned_ids
            ],
            ignore_conflicts=True,
        )
        created = list(
            Task.objects.filter(owner=request.user, goal_subtask__in=ids, date=selected_date)
            .exclude(pk__in=existing_pks)
            .order_by("id")
        )
        return Response(
            {
                "tasks": TaskSerializer(created, many=True).data,
                "added_count": len(created),
                "skipped_ids": sorted(planned_ids),
            },
            status=status.HTTP_201_CREATED,
        )


class CalendarProgressView(APIView):
    def get(self, request):
        raw_month = request.query_params.get("month", "")
        try:
            year, month = (int(part) for part in raw_month.split("-", 1))
            start = date(year, month, 1)
            end = date(year + (month == 12), 1 if month == 12 else month + 1, 1)
        except (TypeError, ValueError):
            raise ValidationError({"month": "Укажите месяц в формате ГГГГ-ММ."}) from None
        materialize_instances(owner=request.user, start=start, end=end - date.resolution)
        rows = (
            Task.objects.filter(owner=request.user, is_cancelled=False, date__gte=start, date__lt=end)
            .values("date")
            .annotate(total=Count("id"), completed=Count("id", filter=Q(is_completed=True)))
            .order_by("date")
        )
        return Response([
            {
                "date": row["date"].isoformat(),
                "total": row["total"],
                "completed": row["completed"],
                "progress": round(row["completed"] * 100 / row["total"]),
            }
            for row in rows
        ])
