from django.urls import path

from .views import HabitCompletionView, HabitDetailView, HabitListCreateView


urlpatterns = [
    path("", HabitListCreateView.as_view(), name="habit-list"),
    path("<int:pk>/", HabitDetailView.as_view(), name="habit-detail"),
    path("<int:pk>/completion/", HabitCompletionView.as_view(), name="habit-completion"),
]
