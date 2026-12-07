import calendar
from dataclasses import dataclass
from datetime import date, timedelta

from django.db import transaction
from django.db.models import Q

from .models import RecurrenceSchedule, Task


@dataclass(frozen=True)
class RecurrenceValues:
    frequency: str
    interval: int
    weekdays: list[int]
    end_date: date | None


def last_day(year: int, month: int) -> int:
    return calendar.monthrange(year, month)[1]


def occurs_on(schedule: RecurrenceSchedule, value: date) -> bool:
    if not schedule.is_active or value < schedule.start_date or (schedule.end_date and value > schedule.end_date):
        return False
    elapsed_days = (value - schedule.start_date).days
    frequency = schedule.frequency
    if frequency == RecurrenceSchedule.Frequency.DAILY:
        return True
    if frequency == RecurrenceSchedule.Frequency.WEEKDAYS:
        return value.weekday() in schedule.weekdays
    if frequency == RecurrenceSchedule.Frequency.WEEKLY:
        return value.weekday() == schedule.start_date.weekday() and elapsed_days % 7 == 0
    if frequency == RecurrenceSchedule.Frequency.INTERVAL_DAYS:
        return elapsed_days % schedule.interval == 0
    if frequency == RecurrenceSchedule.Frequency.INTERVAL_WEEKS:
        return value.weekday() == schedule.start_date.weekday() and elapsed_days % (7 * schedule.interval) == 0
    months = (value.year - schedule.start_date.year) * 12 + value.month - schedule.start_date.month
    expected_day = min(schedule.start_date.day, last_day(value.year, value.month))
    if frequency == RecurrenceSchedule.Frequency.MONTHLY:
        return value.day == expected_day
    if frequency == RecurrenceSchedule.Frequency.INTERVAL_MONTHS:
        return months % schedule.interval == 0 and value.day == expected_day
    return False


def materialize_instances(*, owner, start: date, end: date) -> None:
    schedules = RecurrenceSchedule.objects.filter(
        owner=owner,
        is_active=True,
        start_date__lte=end,
    ).filter(Q(end_date__isnull=True) | Q(end_date__gte=start))
    instances = []
    for schedule in schedules:
        cursor = max(start, schedule.start_date)
        schedule_end = min(end, schedule.end_date) if schedule.end_date else end
        while cursor <= schedule_end:
            if occurs_on(schedule, cursor):
                instances.append(Task(owner=owner, recurrence=schedule, title=schedule.title, date=cursor))
            cursor += timedelta(days=1)
    if instances:
        Task.objects.bulk_create(instances, ignore_conflicts=True)


@transaction.atomic
def split_schedule(*, task: Task, title: str, values: RecurrenceValues | None) -> Task:
    old = RecurrenceSchedule.objects.select_for_update().get(pk=task.recurrence_id, owner=task.owner)
    split_date = task.date
    previous_day = split_date - timedelta(days=1)
    old.end_date = previous_day
    if previous_day < old.start_date:
        old.is_active = False
    old.save(update_fields=["end_date", "is_active", "updated_at"])

    Task.objects.filter(
        recurrence=old,
        date__gte=split_date,
        is_completed=False,
    ).exclude(pk=task.pk).update(is_cancelled=True)

    if values is None:
        task.title = title
        task.recurrence = None
        task.is_cancelled = False
        task.save(update_fields=["title", "recurrence", "is_cancelled", "updated_at"])
        return task

    new_schedule = RecurrenceSchedule.objects.create(
        owner=task.owner,
        title=title,
        frequency=values.frequency,
        interval=values.interval,
        weekdays=values.weekdays,
        start_date=split_date,
        end_date=values.end_date,
    )
    task.title = title
    task.recurrence = new_schedule
    task.is_cancelled = False
    task.save(update_fields=["title", "recurrence", "is_cancelled", "updated_at"])
    return task
