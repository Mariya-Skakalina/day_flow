from collections import defaultdict
from datetime import date, datetime, time, timedelta

from django.db.models import Count, Prefetch, Q
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from goals.models import Goal, GoalCompletionEvent, GoalSubtask
from habits.models import Habit, HabitCompletion
from planner.models import Task
from planner.recurrence import materialize_instances


MAX_RANGE_DAYS = 3660


def local_day(value):
    return timezone.localtime(value).date()


def period_bounds(request):
    start = parse_date(request.query_params.get("start", ""))
    end = parse_date(request.query_params.get("end", ""))
    if start is None or end is None:
        raise ValidationError({"period": "Укажите начало и конец периода в формате ГГГГ-ММ-ДД."})
    if start > end:
        raise ValidationError({"period": "Начало периода не может быть позже окончания."})
    if (end - start).days + 1 > MAX_RANGE_DAYS:
        raise ValidationError({"period": "Период не может превышать 10 лет."})
    zone = timezone.get_current_timezone()
    start_at = timezone.make_aware(datetime.combine(start, time.min), zone)
    end_at = timezone.make_aware(datetime.combine(end + timedelta(days=1), time.min), zone)
    return start, end, start_at, end_at


def every_day(start, end):
    cursor = start
    while cursor <= end:
        yield cursor
        cursor += timedelta(days=1)


def bucket_key(value, granularity):
    if granularity == "week":
        return value - timedelta(days=value.weekday())
    if granularity == "month":
        return value.replace(day=1)
    return value


def bucket_end(value, granularity, period_end):
    if granularity == "week":
        return min(value + timedelta(days=6), period_end)
    if granularity == "month":
        following = date(value.year + (value.month == 12), 1 if value.month == 12 else value.month + 1, 1)
        return min(following - timedelta(days=1), period_end)
    return value


class StatisticsOverviewView(APIView):
    def get(self, request):
        start, end, start_at, end_at = period_bounds(request)
        materialize_instances(owner=request.user, start=start, end=end)

        planned_rows = list(
            Task.objects.filter(owner=request.user, is_cancelled=False, date__range=(start, end))
            .values("date")
            .annotate(total=Count("id"), completed=Count("id", filter=Q(is_completed=True)))
            .order_by("date")
        )
        planned_by_day = {row["date"]: row for row in planned_rows}
        planned_total = sum(row["total"] for row in planned_rows)
        planned_completed = sum(row["completed"] for row in planned_rows)

        ordinary = list(
            Task.objects.filter(
                owner=request.user,
                goal_subtask__isnull=True,
                completed_at__gte=start_at,
                completed_at__lt=end_at,
            ).only("id", "title", "completed_at")
        )
        subtasks = list(
            GoalSubtask.objects.filter(
                goal__owner=request.user,
                is_group=False,
                completed_at__gte=start_at,
                completed_at__lt=end_at,
            ).select_related("goal").only("id", "title", "completed_at", "goal__id", "goal__title")
        )
        ordinary_items = [
            {
                "id": item.pk,
                "kind": "task",
                "title": item.title,
                "goal_title": None,
                "completed_on": local_day(item.completed_at).isoformat(),
            }
            for item in ordinary
        ]
        subtask_items = [
            {
                "id": item.pk,
                "kind": "goal_subtask",
                "title": item.title,
                "goal_title": item.goal.title,
                "completed_on": local_day(item.completed_at).isoformat(),
            }
            for item in subtasks
        ]
        actual_items = ordinary_items + subtask_items
        actual_items.sort(key=lambda item: (item["completed_on"], item["kind"], item["id"]))
        actual_by_day = defaultdict(list)
        for item in actual_items:
            actual_by_day[date.fromisoformat(item["completed_on"])].append(item)

        ordinary_by_day = defaultdict(list)
        for item in ordinary_items:
            ordinary_by_day[date.fromisoformat(item["completed_on"])].append(item)

        span = (end - start).days + 1
        granularity = "day" if span <= 31 else "week" if span <= 180 else "month"
        grouped = defaultdict(list)
        for completed_day, items in ordinary_by_day.items():
            grouped[bucket_key(completed_day, granularity)].extend(items)
        bucket_starts = []
        for value in every_day(start, end):
            key = bucket_key(value, granularity)
            if not bucket_starts or bucket_starts[-1] != key:
                bucket_starts.append(key)
        activity = []
        cumulative = 0
        for value in bucket_starts:
            cumulative += len(grouped[value])
            activity.append({
                "start": max(value, start).isoformat(),
                "end": bucket_end(value, granularity, end).isoformat(),
                "count": len(grouped[value]),
                "cumulative": cumulative,
                "items": grouped[value],
            })

        calendar = []
        for value in every_day(start, end):
            row = planned_by_day.get(value)
            total = row["total"] if row else 0
            completed = row["completed"] if row else 0
            calendar.append({
                "date": value.isoformat(),
                "total": total,
                "completed": completed,
                "progress": round(completed * 100 / total) if total else None,
            })

        active_goals = list(
            Goal.objects.filter(owner=request.user, is_archived=False)
            .annotate(
                total_count=Count("subtasks", filter=Q(subtasks__is_group=False)),
                completed_count=Count("subtasks", filter=Q(subtasks__is_group=False, subtasks__is_completed=True)),
            )
            .order_by("-updated_at", "-id")
        )
        goals = [{
            "id": goal.pk,
            "title": goal.title,
            "completed_count": goal.completed_count,
            "total_count": goal.total_count,
            "progress": round(goal.completed_count * 100 / goal.total_count) if goal.total_count else 0,
        } for goal in active_goals]

        completion_events = list(
            GoalCompletionEvent.objects.filter(
                goal__owner=request.user,
                completed_at__gte=start_at,
                completed_at__lt=end_at,
            ).select_related("goal").order_by("-completed_at", "-id")
        )
        completed_goals = [{
            "event_id": event.pk,
            "goal_id": event.goal_id,
            "title": event.goal.title,
            "completed_on": local_day(event.completed_at).isoformat(),
        } for event in completion_events]
        completed_subtasks = [{
            "id": item.pk,
            "goal_id": item.goal_id,
            "goal_title": item.goal.title,
            "title": item.title,
            "completed_on": local_day(item.completed_at).isoformat(),
        } for item in subtasks]

        habit_completion_prefetch = Prefetch(
            "completions",
            queryset=HabitCompletion.objects.filter(date__range=(start, end)).order_by("date"),
            to_attr="period_completions",
        )
        today = timezone.localdate()
        habits = []
        for habit in Habit.objects.filter(owner=request.user).prefetch_related(habit_completion_prefetch):
            applicable_start = max(start, local_day(habit.created_at))
            applicable_end = min(end, today)
            applicable_dates = list(every_day(applicable_start, applicable_end)) if applicable_start <= applicable_end else []
            applicable_set = set(applicable_dates)
            completed_dates = {item.date for item in habit.period_completions if item.date in applicable_set}
            applicable_count = len(applicable_dates)
            habits.append({
                "id": habit.pk,
                "title": habit.title,
                "completed_days": len(completed_dates),
                "applicable_days": applicable_count,
                "progress": round(len(completed_dates) * 100 / applicable_count) if applicable_count else None,
                "days": [
                    {"date": value.isoformat(), "completed": value in completed_dates}
                    for value in applicable_dates
                ],
            })

        return Response({
            "period": {"start": start.isoformat(), "end": end.isoformat(), "days": span},
            "summary": {
                "completed_tasks": len(actual_items),
                "plan_progress": round(planned_completed * 100 / planned_total) if planned_total else None,
                "planned_total": planned_total,
                "planned_completed": planned_completed,
                "active_days": len(actual_by_day),
                "completed_goals": len(completed_goals),
            },
            "activity": {"granularity": granularity, "buckets": activity},
            "calendar": calendar,
            "goals": {
                "active": goals,
                "completed": completed_goals,
                "completed_subtasks": completed_subtasks,
            },
            "habits": habits,
        })
