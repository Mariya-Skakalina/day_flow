from django.urls import path

from .views import NoteDeleteView, NoteDetailView, NoteFolderDeleteView, NoteFolderDetailView, NoteFolderListCreateView, NoteImageUploadView, NoteListCreateView, NoteTagListView


urlpatterns = [
    path("", NoteListCreateView.as_view(), name="note-list"),
    path("tags/", NoteTagListView.as_view(), name="note-tags"),
    path("folders/", NoteFolderListCreateView.as_view(), name="note-folder-list"),
    path("folders/<int:pk>/", NoteFolderDetailView.as_view(), name="note-folder-detail"),
    path("folders/<int:pk>/delete/", NoteFolderDeleteView.as_view(), name="note-folder-delete"),
    path("<int:pk>/", NoteDetailView.as_view(), name="note-detail"),
    path("<int:pk>/delete/", NoteDeleteView.as_view(), name="note-delete"),
    path("<int:pk>/images/", NoteImageUploadView.as_view(), name="note-image-upload"),
]
