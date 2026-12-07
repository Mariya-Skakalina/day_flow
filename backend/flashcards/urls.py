from django.urls import path

from .views import CardDetailView, CardImageView, CardListCreateView, FolderDetailView, FolderListCreateView, TrainingAnswerView, TrainingDetailView, TrainingStartView

urlpatterns = [
    path("folders/", FolderListCreateView.as_view(), name="flashcard-folder-list"),
    path("folders/<int:pk>/", FolderDetailView.as_view(), name="flashcard-folder-detail"),
    path("cards/", CardListCreateView.as_view(), name="flashcard-card-list"),
    path("cards/<int:pk>/", CardDetailView.as_view(), name="flashcard-card-detail"),
    path("cards/<int:pk>/image/", CardImageView.as_view(), name="flashcard-card-image"),
    path("training/start/", TrainingStartView.as_view(), name="flashcard-training-start"),
    path("training/<int:pk>/", TrainingDetailView.as_view(), name="flashcard-training-detail"),
    path("training/<int:pk>/answer/", TrainingAnswerView.as_view(), name="flashcard-training-answer"),
]
