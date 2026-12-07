from datetime import date
from urllib.parse import urlsplit

from django.db import IntegrityError, transaction
from rest_framework import serializers

from .models import LeisureItem, LeisureTag


def clean_names(values, *, maximum, label):
    cleaned = []
    seen = set()
    for value in values:
        name = " ".join(value.strip().split())
        if not name:
            continue
        key = name.casefold()
        if key not in seen:
            cleaned.append(name)
            seen.add(key)
    if len(cleaned) > maximum:
        raise serializers.ValidationError(f"Можно указать не больше {maximum} {label}.")
    return cleaned


class LeisureTagSerializer(serializers.ModelSerializer):
    class Meta:
        model = LeisureTag
        fields = ["id", "name", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_name(self, value):
        value = " ".join(value.strip().lstrip("#").split())
        if not value:
            raise serializers.ValidationError("Введите название тега.")
        owner = self.context["request"].user
        duplicates = LeisureTag.objects.filter(owner=owner, name__iexact=value)
        if self.instance:
            duplicates = duplicates.exclude(pk=self.instance.pk)
        if duplicates.exists():
            raise serializers.ValidationError("Такой тег уже существует.")
        return value


class LeisureItemSerializer(serializers.ModelSerializer):
    tags = serializers.ListField(child=serializers.CharField(max_length=50), required=False, write_only=True)
    alternative_names = serializers.ListField(child=serializers.CharField(max_length=220), required=False)
    watch_links = serializers.ListField(child=serializers.CharField(max_length=500), required=False)
    cover_url = serializers.SerializerMethodField()
    format_label = serializers.CharField(source="get_format_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    release_year = serializers.IntegerField(required=False, allow_null=True, min_value=1888, max_value=date.today().year + 5)
    total_episodes = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    current_episode = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    rating = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=10)

    class Meta:
        model = LeisureItem
        fields = [
            "id", "title", "alternative_names", "cover_url", "format", "format_label", "country",
            "release_year", "description", "status", "status_label", "total_episodes", "current_episode",
            "rating", "watch_links", "tags", "comment", "is_favorite", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "cover_url", "format_label", "status_label", "created_at", "updated_at"]
        extra_kwargs = {
            "format": {"required": False, "allow_blank": True},
            "country": {"required": False, "allow_blank": True},
            "description": {"required": False, "allow_blank": True},
            "comment": {"required": False, "allow_blank": True},
            "is_favorite": {"required": False},
            "status": {"required": False},
        }

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["tags"] = [tag.name for tag in instance.tags.all()]
        return data

    def get_cover_url(self, obj):
        return obj.cover.url if obj.cover else None

    def validate_title(self, value):
        value = " ".join(value.strip().split())
        if not value:
            raise serializers.ValidationError("Введите название произведения.")
        return value

    def validate_alternative_names(self, values):
        return clean_names(values, maximum=20, label="альтернативных названий")

    def validate_tags(self, values):
        return clean_names([value.lstrip("#") for value in values], maximum=20, label="тегов")

    def validate_watch_links(self, values):
        cleaned = []
        seen = set()
        for value in values:
            value = value.strip()
            if not value:
                continue
            parsed = urlsplit(value)
            if parsed.scheme not in {"http", "https"} or not parsed.netloc:
                raise serializers.ValidationError("Ссылки должны начинаться с http:// или https://.")
            if value not in seen:
                cleaned.append(value)
                seen.add(value)
        if len(cleaned) > 20:
            raise serializers.ValidationError("Можно указать не больше 20 ссылок.")
        return cleaned

    def validate(self, attrs):
        total = attrs.get("total_episodes", getattr(self.instance, "total_episodes", None))
        current = attrs.get("current_episode", getattr(self.instance, "current_episode", None))
        if total is not None and current is not None and current > total:
            raise serializers.ValidationError({"current_episode": "Текущая серия не может превышать общее количество серий."})
        return attrs

    def set_tags(self, item, names):
        tags = []
        for name in names:
            existing = LeisureTag.objects.filter(owner=item.owner, name__iexact=name).first()
            if existing:
                tags.append(existing)
                continue
            try:
                with transaction.atomic():
                    tags.append(LeisureTag.objects.create(owner=item.owner, name=name))
            except IntegrityError:
                tags.append(LeisureTag.objects.get(owner=item.owner, name__iexact=name))
        item.tags.set(tags)

    @transaction.atomic
    def create(self, validated_data):
        tags = validated_data.pop("tags", [])
        item = super().create(validated_data)
        self.set_tags(item, tags)
        return item

    @transaction.atomic
    def update(self, instance, validated_data):
        tags = validated_data.pop("tags", None)
        item = super().update(instance, validated_data)
        if tags is not None:
            self.set_tags(item, tags)
        return item


class LeisureCoverSerializer(serializers.Serializer):
    cover = serializers.ImageField(write_only=True)
    cover_url = serializers.CharField(read_only=True)

    def validate_cover(self, value):
        if value.size > 5 * 1024 * 1024:
            raise serializers.ValidationError("Размер обложки не должен превышать 5 МБ.")
        content_type = getattr(value, "content_type", "")
        extensions = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
        if content_type not in extensions:
            raise serializers.ValidationError("Поддерживаются JPEG, PNG и WebP.")
        image = getattr(value, "image", None)
        if image and image.width * image.height > 24_000_000:
            raise serializers.ValidationError("Разрешение изображения слишком большое.")
        value.name = f"cover{extensions[content_type]}"
        return value


class RecommendationSerializer(LeisureItemSerializer):
    matching_count = serializers.IntegerField(read_only=True)
    common_tags = serializers.SerializerMethodField()

    class Meta(LeisureItemSerializer.Meta):
        fields = LeisureItemSerializer.Meta.fields + ["matching_count", "common_tags"]

    def get_common_tags(self, obj):
        source_ids = self.context.get("source_tag_ids", set())
        return [tag.name for tag in obj.tags.all() if tag.pk in source_ids]
