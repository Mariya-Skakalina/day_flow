from django.urls import path

from .views import CalendarProgressView, PlanGoalSubtaskBulkView, PlanGoalSubtaskView, TaskDetailView, TaskListCreateView


urlpatterns = [
    path("tasks/", TaskListCreateView.as_view(), name="task-list"),
    path("tasks/<int:pk>/", TaskDetailView.as_view(), name="task-detail"),
    path("goal-tasks/", PlanGoalSubtaskView.as_view(), name="goal-task-plan"),
    path("goal-tasks/bulk/", PlanGoalSubtaskBulkView.as_view(), name="goal-task-plan-bulk"),
    path("calendar/", CalendarProgressView.as_view(), name="calendar-progress"),
]
