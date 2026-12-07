from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Note, NoteFolder, NoteTag
from .serializers import NoteFolderSerializer, NoteImageSerializer, NoteSerializer


SORTS = {
    "updated_desc": ("-is_pinned", "-updated_at", "-id"),
    "updated_asc": ("-is_pinned", "updated_at", "id"),
    "created_desc": ("-is_pinned", "-created_at", "-id"),
    "created_asc": ("-is_pinned", "created_at", "id"),
}


class NoteListCreateView(generics.ListCreateAPIView):
    serializer_class = NoteSerializer

    def get_queryset(self):
        state = self.request.query_params.get("state", Note.State.ACTIVE)
        if state not in Note.State.values:
            raise ValidationError({"state": "Неизвестный раздел заметок."})
        queryset = Note.objects.filter(owner=self.request.user, state=state).prefetch_related("tags")
        if self.request.query_params.get("pinned") == "true":
            queryset = queryset.filter(is_pinned=True)
        folder = self.request.query_params.get("folder")
        if folder == "unfiled":
            queryset = queryset.filter(folder__isnull=True)
        elif folder:
            queryset = queryset.filter(folder_id=folder, folder__owner=self.request.user)
        query = self.request.query_params.get("q", "").strip()
        if query:
            queryset = queryset.filter(Q(title__icontains=query) | Q(plain_text__icontains=query))
        tags = [value.strip() for value in self.request.query_params.getlist("tag") if value.strip()]
        if tags:
            for name in tags:
                queryset = queryset.filter(tags__name__iexact=name)
            queryset = queryset.distinct()
        sort = self.request.query_params.get("sort", "updated_desc")
        if sort not in SORTS:
            raise ValidationError({"sort": "Неизвестный порядок сортировки."})
        queryset = queryset.order_by(*SORTS[sort])
        raw_limit = self.request.query_params.get("limit")
        if raw_limit:
            try:
                limit = max(1, min(int(raw_limit), 20))
            except ValueError:
                raise ValidationError({"limit": "Лимит должен быть числом."}) from None
            queryset = queryset[:limit]
        return queryset

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user, state=Note.State.ACTIVE)


class NoteDetailView(generics.RetrieveUpdateAPIView):
    serializer_class = NoteSerializer

    def get_queryset(self):
        return Note.objects.filter(owner=self.request.user).prefetch_related("tags")


class NoteDeleteView(APIView):
    def delete(self, request, pk):
        note = get_object_or_404(Note, pk=pk, owner=request.user)
        permanent = request.query_params.get("permanent") == "true"
        if permanent:
            if note.state != Note.State.TRASHED:
                raise ValidationError({"detail": "Окончательно удалить можно только заметку из корзины."})
            note.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        note.state = Note.State.TRASHED
        note.is_pinned = False
        note.deleted_at = timezone.now()
        note.save(update_fields=["state", "is_pinned", "deleted_at", "updated_at"])
        return Response(NoteSerializer(note).data)


class NoteTagListView(APIView):
    def get(self, request):
        names = NoteTag.objects.filter(owner=request.user, notes__isnull=False).values_list("name", flat=True).distinct()
        return Response(list(names))


class NoteImageUploadView(generics.CreateAPIView):
    serializer_class = NoteImageSerializer
    parser_classes = [MultiPartParser, FormParser]

    def perform_create(self, serializer):
        note = get_object_or_404(Note, pk=self.kwargs["pk"], owner=self.request.user)
        serializer.save(note=note, owner=self.request.user)


def note_folder_queryset(user):
    return NoteFolder.objects.filter(owner=user).annotate(
        note_count=Count("notes", filter=~Q(notes__state=Note.State.TRASHED), distinct=True),
        child_count=Count("children", distinct=True),
    )


class NoteFolderListCreateView(generics.ListCreateAPIView):
    serializer_class = NoteFolderSerializer
    def get_queryset(self): return note_folder_queryset(self.request.user)
    def perform_create(self, serializer): serializer.save(owner=self.request.user)


class NoteFolderDetailView(generics.RetrieveUpdateAPIView):
    serializer_class = NoteFolderSerializer
    def get_queryset(self): return note_folder_queryset(self.request.user)


class NoteFolderDeleteView(APIView):
    @transaction.atomic
    def delete(self, request, pk):
        folder = get_object_or_404(NoteFolder.objects.select_for_update(), pk=pk, owner=request.user)
        strategy = request.data.get("strategy")
        if strategy not in {"move", "unfiled", "trash"}:
            raise ValidationError({"strategy": "Выберите, что сделать с заметками папки."})
        folder_ids = [folder.id, *folder.children.values_list("id", flat=True)]
        notes = Note.objects.filter(owner=request.user, folder_id__in=folder_ids)
        affected_count = notes.count()
        if strategy == "move":
            destination = get_object_or_404(NoteFolder, pk=request.data.get("destination"), owner=request.user)
            if destination.id in folder_ids:
                raise ValidationError({"destination": "Выберите папку вне удаляемой структуры."})
            notes.update(folder=destination)
        elif strategy == "unfiled":
            notes.update(folder=None)
        else:
            notes.update(folder=None, state=Note.State.TRASHED, is_pinned=False, deleted_at=timezone.now())
        result = {"moved_notes": affected_count, "removed_children": len(folder_ids) - 1}
        folder.delete()
        return Response(result, status=status.HTTP_200_OK)
