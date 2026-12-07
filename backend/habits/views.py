from django.db.models import Prefetch
from django.utils.dateparse import parse_date
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Habit, HabitCompletion
from .serializers import HabitSerializer


def parse_requested_date(raw_date):
    value = parse_date(raw_date or "")
    if value is None:
        raise ValidationError({"date": "Укажите дату в формате ГГГГ-ММ-ДД."})
    return value


class HabitListCreateView(generics.ListCreateAPIView):
    serializer_class = HabitSerializer

    def selected_date(self):
        if not hasattr(self, "_selected_date"):
            self._selected_date = parse_requested_date(self.request.query_params.get("date"))
        return self._selected_date

    def get_queryset(self):
        selected_date = self.selected_date()
        completion_query = HabitCompletion.objects.filter(date=selected_date)
        return Habit.objects.filter(owner=self.request.user).prefetch_related(
            Prefetch("completions", queryset=completion_query, to_attr="selected_completions")
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["selected_date"] = self.selected_date()
        return context

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class HabitDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = HabitSerializer

    def get_queryset(self):
        return Habit.objects.filter(owner=self.request.user)


class HabitCompletionView(APIView):
    def get_habit(self, request, pk):
        try:
            return Habit.objects.get(pk=pk, owner=request.user)
        except Habit.DoesNotExist:
            from rest_framework.exceptions import NotFound
            raise NotFound() from None

    def completion_date(self, request):
        return parse_requested_date(request.data.get("date") or request.query_params.get("date"))

    def post(self, request, pk):
        habit = self.get_habit(request, pk)
        selected_date = self.completion_date(request)
        HabitCompletion.objects.get_or_create(habit=habit, date=selected_date)
        return Response({"completed": True, "date": selected_date})

    def delete(self, request, pk):
        habit = self.get_habit(request, pk)
        selected_date = self.completion_date(request)
        HabitCompletion.objects.filter(habit=habit, date=selected_date).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
