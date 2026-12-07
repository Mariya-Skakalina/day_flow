import random
import unicodedata

from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import LanguageCard, LanguageFolder, TrainingAnswer, TrainingSession
from .serializers import CardImageSerializer, LanguageCardSerializer, LanguageFolderSerializer, TrainingSessionSerializer


def folder_queryset(user):
    return LanguageFolder.objects.filter(owner=user).annotate(
        total_count=Count("cards", distinct=True),
        learning_count=Count("cards", filter=Q(cards__status=LanguageCard.Status.LEARNING), distinct=True),
        review_count=Count("cards", filter=Q(cards__status=LanguageCard.Status.REVIEW), distinct=True),
        archived_count=Count("cards", filter=Q(cards__status=LanguageCard.Status.ARCHIVED), distinct=True),
    )


class FolderListCreateView(generics.ListCreateAPIView):
    serializer_class = LanguageFolderSerializer
    def get_queryset(self): return folder_queryset(self.request.user)
    def perform_create(self, serializer): serializer.save(owner=self.request.user)


class FolderDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = LanguageFolderSerializer
    def get_queryset(self): return folder_queryset(self.request.user)

    def perform_destroy(self, instance):
        for card in instance.cards.exclude(image=""):
            if card.image:
                card.image.delete(save=False)
        instance.delete()


class CardListCreateView(generics.ListCreateAPIView):
    serializer_class = LanguageCardSerializer

    def get_queryset(self):
        queryset = LanguageCard.objects.filter(folder__owner=self.request.user).select_related("folder")
        folder = self.request.query_params.get("folder")
        if folder:
            queryset = queryset.filter(folder_id=folder)
        card_status = self.request.query_params.get("status")
        if card_status:
            if card_status not in LanguageCard.Status.values:
                raise ValidationError({"status": "Неизвестный статус карточки."})
            queryset = queryset.filter(status=card_status)
        query = self.request.query_params.get("q", "").strip()
        if query:
            queryset = queryset.filter(Q(term__icontains=query) | Q(translation__icontains=query) | Q(alternative_terms__icontains=query) | Q(alternative_translations__icontains=query))
        return queryset


class CardDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = LanguageCardSerializer
    def get_queryset(self): return LanguageCard.objects.filter(folder__owner=self.request.user).select_related("folder")

    def perform_destroy(self, instance):
        if instance.image:
            instance.image.delete(save=False)
        instance.delete()


class CardImageView(APIView):
    parser_classes = [MultiPartParser, FormParser]
    def post(self, request, pk):
        card = get_object_or_404(LanguageCard, pk=pk, folder__owner=request.user)
        serializer = CardImageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if card.image:
            card.image.delete(save=False)
        card.image = serializer.validated_data["image"]
        card.save(update_fields=["image", "updated_at"])
        return Response({"image_url": card.image.url})

    def delete(self, request, pk):
        card = get_object_or_404(LanguageCard, pk=pk, folder__owner=request.user)
        if card.image:
            card.image.delete(save=True)
        return Response(status=status.HTTP_204_NO_CONTENT)


def normalize_answer(value):
    return unicodedata.normalize("NFC", value.strip()).casefold()


def task_payload(session, card, task_type):
    payload = {"session_id": session.id, "index": session.current_index + 1, "total": len(session.card_order), "card_id": card.id, "task_type": task_type}
    if task_type == TrainingSession.Mode.TO_TARGET:
        payload.update({"instruction": "Переведите на изучаемый язык", "prompt": card.translation, "image_url": None})
    elif task_type == TrainingSession.Mode.TO_RUSSIAN:
        payload.update({"instruction": "Переведите на русский язык", "prompt": card.term, "image_url": None})
    else:
        payload.update({"instruction": "Напишите слово по изображению", "prompt": "", "image_url": card.image.url if card.image else None})
    return payload


def current_task(session):
    if session.current_index >= len(session.card_order):
        return None
    card = LanguageCard.objects.filter(pk=session.card_order[session.current_index], folder=session.folder).first()
    if not card:
        session.current_index += 1
        session.save(update_fields=["current_index"])
        return current_task(session)
    return task_payload(session, card, session.task_types[session.current_index])


class TrainingStartView(APIView):
    @transaction.atomic
    def post(self, request):
        folder = get_object_or_404(LanguageFolder, pk=request.data.get("folder"), owner=request.user)
        source_status = request.data.get("source_status")
        if source_status not in {LanguageCard.Status.REVIEW, LanguageCard.Status.ARCHIVED}:
            raise ValidationError({"source_status": "Тренировка доступна для повторения или архива."})
        mode = request.data.get("mode")
        if mode not in TrainingSession.Mode.values:
            raise ValidationError({"mode": "Выберите режим тренировки."})
        raw_count = request.data.get("count", "all")
        try:
            count = None if raw_count == "all" else int(raw_count)
        except (TypeError, ValueError):
            raise ValidationError({"count": "Можно выбрать 10, 20, 50 или все карточки."}) from None
        if count is not None and count not in {10, 20, 50}:
            raise ValidationError({"count": "Можно выбрать 10, 20, 50 или все карточки."})
        queryset = LanguageCard.objects.filter(folder=folder, status=source_status)
        retry_ids = request.data.get("card_ids")
        if retry_ids is not None:
            queryset = queryset.filter(id__in=retry_ids)
        if mode == TrainingSession.Mode.IMAGE:
            queryset = queryset.filter(image__isnull=False).exclude(image="")
        cards = list(queryset)
        random.shuffle(cards)
        if count:
            cards = cards[:count]
        if not cards:
            raise ValidationError({"detail": "Нет подходящих карточек для этой тренировки."})
        task_types = []
        for card in cards:
            if mode == TrainingSession.Mode.MIXED:
                options = [TrainingSession.Mode.TO_TARGET, TrainingSession.Mode.TO_RUSSIAN]
                if card.image:
                    options.append(TrainingSession.Mode.IMAGE)
                task_types.append(random.choice(options))
            else:
                task_types.append(mode)
        session = TrainingSession.objects.create(folder=folder, source_status=source_status, mode=mode, card_order=[card.id for card in cards], task_types=task_types)
        return Response({"session": TrainingSessionSerializer(session).data, "task": current_task(session)}, status=status.HTTP_201_CREATED)


class TrainingAnswerView(APIView):
    @transaction.atomic
    def post(self, request, pk):
        session = get_object_or_404(TrainingSession.objects.select_for_update(), pk=pk, folder__owner=request.user)
        if session.completed_at:
            raise ValidationError({"detail": "Тренировка уже завершена."})
        task = current_task(session)
        if not task:
            raise ValidationError({"detail": "В тренировке больше нет заданий."})
        card = get_object_or_404(LanguageCard, pk=task["card_id"], folder=session.folder)
        skipped = bool(request.data.get("skipped", False))
        user_answer = str(request.data.get("answer", ""))
        if task["task_type"] == TrainingSession.Mode.TO_RUSSIAN:
            variants = [card.translation, *card.alternative_translations]
        else:
            variants = [card.term, *card.alternative_terms]
        correct = not skipped and normalize_answer(user_answer) in {normalize_answer(value) for value in variants}
        answer = TrainingAnswer.objects.create(session=session, card=card, card_term=card.term, card_translation=card.translation, task_type=task["task_type"], user_answer=user_answer, correct_answer=variants[0], is_correct=correct, is_skipped=skipped)
        session.current_index += 1
        if session.current_index >= len(session.card_order):
            session.completed_at = timezone.now()
        session.save(update_fields=["current_index", "completed_at"])
        next_task = current_task(session)
        return Response({"result": {"id": answer.id, "is_correct": correct, "is_skipped": skipped, "user_answer": user_answer, "correct_answer": variants[0]}, "next_task": next_task, "completed": next_task is None})


class TrainingDetailView(generics.RetrieveAPIView):
    serializer_class = TrainingSessionSerializer
    def get_queryset(self): return TrainingSession.objects.filter(folder__owner=self.request.user).prefetch_related("answers")
