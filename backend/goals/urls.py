from django.urls import path

from .views import (
    AvailableSubtaskListView,
    GoalBulkSubtaskCreateView,
    GoalCompleteView,
    GoalDetailView,
    GoalListCreateView,
    GoalSubtaskCompleteView,
    GoalSubtaskCreateView,
    GoalSubtaskDetailView,
)


urlpatterns = [
    path("", GoalListCreateView.as_view(), name="goal-list"),
    path("<int:pk>/", GoalDetailView.as_view(), name="goal-detail"),
    path("<int:pk>/complete/", GoalCompleteView.as_view(), name="goal-complete"),
    path("<int:goal_pk>/subtasks/", GoalSubtaskCreateView.as_view(), name="goal-subtask-create"),
    path("<int:goal_pk>/bulk-subtasks/", GoalBulkSubtaskCreateView.as_view(), name="goal-subtask-bulk"),
    path("subtasks/available/", AvailableSubtaskListView.as_view(), name="goal-subtask-available"),
    path("subtasks/<int:pk>/", GoalSubtaskDetailView.as_view(), name="goal-subtask-detail"),
    path("subtasks/<int:pk>/complete/", GoalSubtaskCompleteView.as_view(), name="goal-subtask-complete"),
]
