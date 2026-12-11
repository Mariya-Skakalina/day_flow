from types import SimpleNamespace

from django.db.models import Prefetch
from django.utils.dateparse import parse_date
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Goal, GoalSubtask
from .serializers import AvailableSubtaskSerializer, GoalSerializer, GoalSubtaskSerializer
from .services import (
    add_subtask,
    bulk_add_subtasks,
    complete_empty_goal,
    complete_subtask,
    delete_subtask,
    rename_subtask,
)
from .tree import ancestor_path


def goal_queryset(user):
    return Goal.objects.filter(owner=user).prefetch_related(
        Prefetch("subtasks", queryset=GoalSubtask.objects.order_by("position", "created_at", "id"))
    )


class GoalListCreateView(generics.ListCreateAPIView):
    serializer_class = GoalSerializer

    def get_queryset(self):
        archived = self.request.query_params.get("status", "active") == "archived"
        return goal_queryset(self.request.user).filter(is_archived=archived)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class GoalDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = GoalSerializer

    def get_queryset(self):
        return goal_queryset(self.request.user)


class GoalCompleteView(APIView):
    def post(self, request, pk):
        try:
            result = complete_empty_goal(goal_id=pk, owner=request.user)
        except Goal.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as error:
            raise ValidationError({"detail": str(error)}) from error
        goal = goal_queryset(request.user).get(pk=result.goal.pk)
        return Response({"goal": GoalSerializer(goal).data, "celebration": result.celebration})


def parse_parent_id(request):
    parent_id = request.data.get("parent_id")
    if parent_id is None:
        return None
    try:
        return int(parent_id)
    except (TypeError, ValueError):
        raise ValidationError({"parent_id": "Некорректная группа."}) from None


class GoalSubtaskCreateView(APIView):
    def post(self, request, goal_pk):
        serializer = GoalSubtaskSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        parent_id = parse_parent_id(request)
        is_group = bool(request.data.get("is_group", False))
        try:
            goal, _, reactivated = add_subtask(
                goal_id=goal_pk,
                owner=request.user,
                title=serializer.validated_data["title"],
                parent_id=parent_id,
                is_group=is_group,
            )
        except Goal.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as error:
            raise ValidationError({"detail": str(error)}) from error
        refreshed = goal_queryset(request.user).get(pk=goal.pk)
        return Response(
            {"goal": GoalSerializer(refreshed).data, "reactivated": reactivated},
            status=status.HTTP_201_CREATED,
        )


class GoalBulkSubtaskCreateView(APIView):
    def post(self, request, goal_pk):
        parent_id = parse_parent_id(request)
        try:
            goal, created_count, reactivated = bulk_add_subtasks(
                goal_id=goal_pk,
                owner=request.user,
                parent_id=parent_id,
                items=request.data.get("items"),
            )
        except Goal.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as error:
            raise ValidationError({"detail": str(error)}) from error
        refreshed = goal_queryset(request.user).get(pk=goal.pk)
        return Response(
            {"goal": GoalSerializer(refreshed).data, "reactivated": reactivated, "created_count": created_count},
            status=status.HTTP_201_CREATED,
        )


class GoalSubtaskDetailView(APIView):
    def patch(self, request, pk):
        serializer = GoalSubtaskSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        if "title" not in serializer.validated_data:
            raise ValidationError({"title": "Передайте новое название подзадачи."})
        try:
            subtask = rename_subtask(
                subtask_id=pk,
                owner=request.user,
                title=serializer.validated_data["title"],
            )
        except GoalSubtask.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(GoalSubtaskSerializer(subtask).data)

    def delete(self, request, pk):
        try:
            delete_subtask(subtask_id=pk, owner=request.user)
        except GoalSubtask.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)


class GoalSubtaskCompleteView(APIView):
    def post(self, request, pk):
        try:
            result = complete_subtask(subtask_id=pk, owner=request.user)
        except GoalSubtask.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as error:
            raise ValidationError({"detail": str(error)}) from error
        goal = goal_queryset(request.user).get(pk=result.goal.pk)
        return Response({
            "goal": GoalSerializer(goal).data,
            "celebration": result.celebration,
            "affected_dates": result.affected_dates,
        })


class AvailableSubtaskListView(generics.ListAPIView):
    serializer_class = AvailableSubtaskSerializer

    def get_queryset(self):
        selected_date = parse_date(self.request.query_params.get("date", ""))
        if selected_date is None:
            raise ValidationError({"date": "Укажите дату в формате ГГГГ-ММ-ДД."})
        return (
            GoalSubtask.objects.filter(
                goal__owner=self.request.user,
                goal__is_archived=False,
                is_completed=False,
                is_group=False,
            )
            .exclude(day_entries__date=selected_date)
            .select_related("goal")
            .order_by("goal__created_at", "position", "created_at", "id")
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        subtasks = list(self.get_queryset())
        goal_ids = {item.goal_id for item in subtasks}
        rows = GoalSubtask.objects.filter(goal_id__in=goal_ids).values("id", "title", "parent_id")
        by_id = {row["id"]: SimpleNamespace(**row) for row in rows}
        context["paths"] = {item.pk: ancestor_path(item, by_id) for item in subtasks}
        return context
