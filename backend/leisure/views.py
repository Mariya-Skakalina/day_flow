from django.db import IntegrityError
from django.db.models import Case, Count, F, IntegerField, Prefetch, Q, When
from django.db.models.functions import Lower
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import LeisureItem, LeisureTag
from .serializers import LeisureCoverSerializer, LeisureItemSerializer, LeisureTagSerializer, RecommendationSerializer


SORTS = {
    "created_desc": ("-created_at", "-id"),
    "created_asc": ("created_at", "id"),
    "title_asc": (Lower("title"), "id"),
    "title_desc": (Lower("title").desc(), "id"),
    "rating_desc": (F("rating").desc(nulls_last=True), Lower("title"), "id"),
    "rating_asc": (F("rating").asc(nulls_last=True), Lower("title"), "id"),
}


def owned_items(user):
    return LeisureItem.objects.filter(owner=user).prefetch_related("tags")


class LeisureItemListCreateView(generics.ListCreateAPIView):
    serializer_class = LeisureItemSerializer

    def get_queryset(self):
        queryset = owned_items(self.request.user)
        query = self.request.query_params.get("q", "").strip()
        if query:
            queryset = queryset.filter(
                Q(title__icontains=query)
                | Q(alternative_names__icontains=query)
                | Q(description__icontains=query)
                | Q(tags__name__icontains=query)
            )
        item_format = self.request.query_params.get("format", "")
        if item_format:
            if item_format not in LeisureItem.Format.values:
                raise ValidationError({"format": "Неизвестный формат произведения."})
            queryset = queryset.filter(format=item_format)
        item_status = self.request.query_params.get("status", "")
        if item_status:
            if item_status not in LeisureItem.Status.values:
                raise ValidationError({"status": "Неизвестный статус просмотра."})
            queryset = queryset.filter(status=item_status)
        country = self.request.query_params.get("country", "").strip()
        if country:
            queryset = queryset.filter(country__iexact=country)
        favorite = self.request.query_params.get("favorite", "")
        if favorite:
            if favorite not in {"true", "false"}:
                raise ValidationError({"favorite": "Параметр favorite должен быть true или false."})
            queryset = queryset.filter(is_favorite=favorite == "true")
        raw_rating = self.request.query_params.get("rating_min", "")
        if raw_rating:
            try:
                rating = int(raw_rating)
            except ValueError:
                raise ValidationError({"rating_min": "Оценка должна быть числом от 1 до 10."}) from None
            if not 1 <= rating <= 10:
                raise ValidationError({"rating_min": "Оценка должна быть числом от 1 до 10."})
            queryset = queryset.filter(rating__gte=rating)

        tags = [value.strip() for value in self.request.query_params.getlist("tag") if value.strip()]
        mode = self.request.query_params.get("tag_mode", "and")
        if mode not in {"and", "or"}:
            raise ValidationError({"tag_mode": "Выберите режим and или or."})
        if tags and mode == "and":
            for name in tags:
                queryset = queryset.filter(tags__name__iexact=name)
        elif tags:
            condition = Q()
            for name in tags:
                condition |= Q(tags__name__iexact=name)
            queryset = queryset.filter(condition)

        sort = self.request.query_params.get("sort", "created_desc")
        if sort not in SORTS:
            raise ValidationError({"sort": "Неизвестный порядок сортировки."})
        return queryset.distinct().order_by(*SORTS[sort])

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class LeisureItemDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = LeisureItemSerializer

    def get_queryset(self):
        return owned_items(self.request.user)


class LeisureCoverView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, pk):
        item = get_object_or_404(LeisureItem, pk=pk, owner=request.user)
        serializer = LeisureCoverSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        item.cover = serializer.validated_data["cover"]
        item.save(update_fields=["cover", "updated_at"])
        return Response({"cover_url": item.cover.url}, status=status.HTTP_200_OK)

    def delete(self, request, pk):
        item = get_object_or_404(LeisureItem, pk=pk, owner=request.user)
        item.cover.delete(save=True)
        return Response(status=status.HTTP_204_NO_CONTENT)


class LeisureTagListCreateView(generics.ListCreateAPIView):
    serializer_class = LeisureTagSerializer

    def get_queryset(self):
        return LeisureTag.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        try:
            serializer.save(owner=self.request.user)
        except IntegrityError as error:
            raise ValidationError({"name": "Такой тег уже существует."}) from error


class LeisureTagDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = LeisureTagSerializer

    def get_queryset(self):
        return LeisureTag.objects.filter(owner=self.request.user)


class LeisureRecommendationView(APIView):
    def get(self, request, pk):
        item = get_object_or_404(owned_items(request.user), pk=pk)
        source_tag_ids = set(item.tags.values_list("id", flat=True))
        if not source_tag_ids:
            return Response([])
        hide_watched = request.query_params.get("hide_watched", "false")
        if hide_watched not in {"true", "false"}:
            raise ValidationError({"hide_watched": "Параметр должен быть true или false."})
        tag_prefetch = Prefetch("tags", queryset=LeisureTag.objects.filter(owner=request.user).order_by(Lower("name"), "id"))
        candidates = (
            LeisureItem.objects.filter(owner=request.user, tags__id__in=source_tag_ids)
            .exclude(pk=item.pk)
            .exclude(status=LeisureItem.Status.DROPPED)
        )
        if hide_watched == "true":
            candidates = candidates.exclude(status=LeisureItem.Status.WATCHED)
        candidates = (
            candidates.annotate(
                matching_count=Count("tags", filter=Q(tags__id__in=source_tag_ids), distinct=True),
                status_priority=Case(
                    When(status__in=[LeisureItem.Status.UNWATCHED, LeisureItem.Status.PLANNED], then=0),
                    When(status=LeisureItem.Status.WATCHING, then=1),
                    default=2,
                    output_field=IntegerField(),
                ),
            )
            .prefetch_related(tag_prefetch)
            .order_by("status_priority", "-matching_count", Lower("title"), "id")
            .distinct()
        )
        return Response(RecommendationSerializer(candidates, many=True, context={"source_tag_ids": source_tag_ids}).data)
