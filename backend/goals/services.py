from dataclasses import dataclass

from django.db import transaction
from django.utils import timezone

from .models import Goal, GoalCompletionEvent, GoalSubtask


@dataclass(frozen=True)
class CompletionResult:
    goal: Goal
    subtask: GoalSubtask | None
    celebration: str | None
    affected_dates: list[str]


@transaction.atomic
def complete_subtask(*, subtask_id: int, owner) -> CompletionResult:
    subtask = (
        GoalSubtask.objects.select_for_update()
        .select_related("goal")
        .get(pk=subtask_id, goal__owner=owner)
    )
    goal = Goal.objects.select_for_update().get(pk=subtask.goal_id, owner=owner)
    if subtask.is_completed:
        return CompletionResult(goal, subtask, None, [])

    from planner.models import Task

    now = timezone.now()
    linked_tasks = list(Task.objects.select_for_update().filter(goal_subtask=subtask).only("id", "date"))
    affected_dates = sorted({task.date.isoformat() for task in linked_tasks})
    subtask.is_completed = True
    subtask.completed_at = now
    subtask.save(update_fields=["is_completed", "completed_at", "updated_at"])
    Task.objects.filter(pk__in=[task.pk for task in linked_tasks]).update(
        is_completed=True,
        completed_at=now,
        updated_at=now,
    )

    goal_completed = not GoalSubtask.objects.filter(goal=goal, is_completed=False).exists()
    if goal_completed:
        goal.is_archived = True
        goal.completed_at = now
        goal.save(update_fields=["is_archived", "completed_at", "updated_at"])
        GoalCompletionEvent.objects.create(goal=goal, completed_at=now)
    return CompletionResult(goal, subtask, "goal" if goal_completed else "task", affected_dates)


@transaction.atomic
def complete_empty_goal(*, goal_id: int, owner) -> CompletionResult:
    goal = Goal.objects.select_for_update().get(pk=goal_id, owner=owner)
    if goal.subtasks.exists():
        raise ValueError("Цель с подзадачами завершается после выполнения всех подзадач.")
    if goal.is_archived:
        return CompletionResult(goal, None, None, [])
    goal.is_archived = True
    goal.completed_at = timezone.now()
    goal.save(update_fields=["is_archived", "completed_at", "updated_at"])
    GoalCompletionEvent.objects.create(goal=goal, completed_at=goal.completed_at)
    return CompletionResult(goal, None, "goal", [])


@transaction.atomic
def add_subtask(*, goal_id: int, owner, title: str) -> tuple[Goal, GoalSubtask, bool]:
    goal = Goal.objects.select_for_update().get(pk=goal_id, owner=owner)
    reactivated = goal.is_archived
    if reactivated:
        goal.is_archived = False
        goal.completed_at = None
        goal.save(update_fields=["is_archived", "completed_at", "updated_at"])
    subtask = GoalSubtask.objects.create(goal=goal, title=title)
    return goal, subtask, reactivated


@transaction.atomic
def rename_subtask(*, subtask_id: int, owner, title: str) -> GoalSubtask:
    subtask = GoalSubtask.objects.select_for_update().get(pk=subtask_id, goal__owner=owner)
    subtask.title = title
    subtask.save(update_fields=["title", "updated_at"])
    from planner.models import Task
    Task.objects.filter(goal_subtask=subtask).update(title=title, updated_at=timezone.now())
    return subtask


@transaction.atomic
def delete_subtask(*, subtask_id: int, owner) -> Goal:
    subtask = GoalSubtask.objects.select_for_update().get(pk=subtask_id, goal__owner=owner)
    goal = Goal.objects.select_for_update().get(pk=subtask.goal_id, owner=owner)
    subtask.delete()
    remaining = goal.subtasks.count()
    incomplete = goal.subtasks.filter(is_completed=False).exists()
    if remaining and not incomplete and not goal.is_archived:
        goal.is_archived = True
        goal.completed_at = timezone.now()
        goal.save(update_fields=["is_archived", "completed_at", "updated_at"])
        GoalCompletionEvent.objects.create(goal=goal, completed_at=goal.completed_at)
    return goal
