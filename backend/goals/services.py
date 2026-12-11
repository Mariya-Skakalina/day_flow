from dataclasses import dataclass

from django.db import models, transaction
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
    if subtask.is_group:
        raise ValueError("Группу нельзя отметить выполненной — выполняйте задания внутри неё.")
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

    goal_completed = not GoalSubtask.objects.filter(goal=goal, is_group=False, is_completed=False).exists()
    if goal_completed:
        goal.is_archived = True
        goal.completed_at = now
        goal.save(update_fields=["is_archived", "completed_at", "updated_at"])
        GoalCompletionEvent.objects.create(goal=goal, completed_at=now)
    return CompletionResult(goal, subtask, "goal" if goal_completed else "task", affected_dates)


@transaction.atomic
def complete_empty_goal(*, goal_id: int, owner) -> CompletionResult:
    goal = Goal.objects.select_for_update().get(pk=goal_id, owner=owner)
    if goal.subtasks.filter(is_group=False).exists():
        raise ValueError("Цель с подзадачами завершается после выполнения всех подзадач.")
    if goal.is_archived:
        return CompletionResult(goal, None, None, [])
    goal.is_archived = True
    goal.completed_at = timezone.now()
    goal.save(update_fields=["is_archived", "completed_at", "updated_at"])
    GoalCompletionEvent.objects.create(goal=goal, completed_at=goal.completed_at)
    return CompletionResult(goal, None, "goal", [])


def locked_goal(*, goal_id: int, owner) -> Goal:
    return Goal.objects.select_for_update().get(pk=goal_id, owner=owner)


def validate_parent(goal: Goal, parent_id: int | None) -> GoalSubtask | None:
    if parent_id is None:
        return None
    parent = GoalSubtask.objects.filter(pk=parent_id, goal=goal, is_group=True).first()
    if parent is None:
        raise ValueError("Группа не найдена в этой цели.")
    return parent


def next_position(goal: Goal, parent: GoalSubtask | None) -> int:
    siblings = GoalSubtask.objects.filter(goal=goal, parent=parent)
    return (siblings.aggregate(models.Max("position"))["position__max"] or 0) + 1


def reactivate_goal(goal: Goal) -> bool:
    if not goal.is_archived:
        return False
    goal.is_archived = False
    goal.completed_at = None
    goal.save(update_fields=["is_archived", "completed_at", "updated_at"])
    return True


@transaction.atomic
def add_subtask(*, goal_id: int, owner, title: str, parent_id: int | None = None, is_group: bool = False) -> tuple[Goal, GoalSubtask, bool]:
    goal = locked_goal(goal_id=goal_id, owner=owner)
    parent = validate_parent(goal, parent_id)
    # пустая группа не должна воскрешать завершённую цель
    reactivated = reactivate_goal(goal) if not is_group else False
    subtask = GoalSubtask.objects.create(
        goal=goal, parent=parent, title=title, is_group=is_group,
        position=next_position(goal, parent),
    )
    return goal, subtask, reactivated


BULK_MAX_NODES = 500
BULK_MAX_DEPTH = 20


@transaction.atomic
def bulk_add_subtasks(*, goal_id: int, owner, parent_id: int | None, items: list) -> tuple[Goal, int, bool]:
    goal = locked_goal(goal_id=goal_id, owner=owner)
    parent = validate_parent(goal, parent_id)
    if not isinstance(items, list) or not items:
        raise ValueError("Передайте непустой список элементов.")

    counters = {}
    created = 0
    has_leaf = False
    stack = [(item, parent, 1) for item in reversed(items)]
    while stack:
        item, node_parent, depth = stack.pop()
        if not isinstance(item, dict):
            raise ValueError("Каждый элемент должен быть объектом с названием.")
        title = str(item.get("title", "")).strip()
        if not title:
            raise ValueError("Введите название каждого элемента.")
        if len(title) > 200:
            raise ValueError("Название элемента не длиннее 200 символов.")
        children = item.get("children") or []
        if not isinstance(children, list):
            raise ValueError("Список дочерних элементов должен быть массивом.")
        if depth > BULK_MAX_DEPTH:
            raise ValueError(f"Слишком глубокая вложенность (максимум {BULK_MAX_DEPTH} уровней).")
        created += 1
        if created > BULK_MAX_NODES:
            raise ValueError(f"Слишком много элементов за один раз (максимум {BULK_MAX_NODES}).")

        key = node_parent.pk if node_parent else None
        if key not in counters:
            counters[key] = next_position(goal, node_parent)
        # ключ children (даже пустой) означает группу; без него — задание
        is_group = "children" in item or bool(item.get("is_group", False))
        node = GoalSubtask.objects.create(
            goal=goal, parent=node_parent, title=title,
            is_group=is_group, position=counters[key],
        )
        counters[key] += 1
        has_leaf = has_leaf or not is_group
        stack.extend((child, node, depth + 1) for child in reversed(children))

    reactivated = reactivate_goal(goal) if has_leaf else False
    return goal, created, reactivated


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
    remaining = goal.subtasks.filter(is_group=False).count()
    incomplete = goal.subtasks.filter(is_group=False, is_completed=False).exists()
    if remaining and not incomplete and not goal.is_archived:
        goal.is_archived = True
        goal.completed_at = timezone.now()
        goal.save(update_fields=["is_archived", "completed_at", "updated_at"])
        GoalCompletionEvent.objects.create(goal=goal, completed_at=goal.completed_at)
    return goal
