import unicodedata

from django.db import IntegrityError, transaction
from rest_framework import serializers

from .models import LanguageCard, LanguageFolder, TrainingAnswer, TrainingSession


def clean_list(values, maximum=20):
    result, seen = [], set()
    for raw in values:
        value = unicodedata.normalize("NFC", raw.strip())
        key = value.casefold()
        if value and key not in seen:
            result.append(value)
            seen.add(key)
    if len(result) > maximum:
        raise serializers.ValidationError(f"Можно указать не больше {maximum} вариантов.")
    return result


class LanguageFolderSerializer(serializers.ModelSerializer):
    total_count = serializers.IntegerField(read_only=True, default=0)
    learning_count = serializers.IntegerField(read_only=True, default=0)
    review_count = serializers.IntegerField(read_only=True, default=0)
    archived_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = LanguageFolder
        fields = ["id", "name", "total_count", "learning_count", "review_count", "archived_count", "created_at", "updated_at"]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_name(self, value):
        value = " ".join(unicodedata.normalize("NFC", value).strip().split())
        if not value:
            raise serializers.ValidationError("Введите название языковой папки.")
        owner = self.context["request"].user
        duplicates = LanguageFolder.objects.filter(owner=owner, name__iexact=value)
        if self.instance:
            duplicates = duplicates.exclude(pk=self.instance.pk)
        if duplicates.exists():
            raise serializers.ValidationError("Папка с таким названием уже существует.")
        return value


class LanguageCardSerializer(serializers.ModelSerializer):
    alternative_translations = serializers.ListField(child=serializers.CharField(max_length=500), required=False)
    alternative_terms = serializers.ListField(child=serializers.CharField(max_length=300), required=False)
    image_url = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = LanguageCard
        fields = ["id", "folder", "term", "translation", "alternative_translations", "alternative_terms", "image_url", "pronunciation", "example", "comment", "status", "status_label", "created_at", "updated_at"]
        read_only_fields = ["id", "image_url", "status_label", "created_at", "updated_at"]
        extra_kwargs = {"status": {"required": False}}

    def get_image_url(self, obj):
        return obj.image.url if obj.image else None

    def validate_folder(self, value):
        if value.owner_id != self.context["request"].user.id:
            raise serializers.ValidationError("Языковая папка не найдена.")
        return value

    def validate_term(self, value):
        value = unicodedata.normalize("NFC", value.strip())
        if not value:
            raise serializers.ValidationError("Введите слово или выражение.")
        return value

    def validate_translation(self, value):
        value = unicodedata.normalize("NFC", value.strip())
        if not value:
            raise serializers.ValidationError("Введите перевод на русский язык.")
        return value

    def validate_alternative_translations(self, values):
        return clean_list(values)

    def validate_alternative_terms(self, values):
        return clean_list(values)


class CardImageSerializer(serializers.Serializer):
    image = serializers.ImageField()

    def validate_image(self, value):
        if value.size > 5 * 1024 * 1024:
            raise serializers.ValidationError("Размер изображения не должен превышать 5 МБ.")
        content_type = getattr(value, "content_type", "")
        extensions = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
        if content_type not in extensions:
            raise serializers.ValidationError("Поддерживаются JPEG, PNG и WebP.")
        image = getattr(value, "image", None)
        if image and image.width * image.height > 24_000_000:
            raise serializers.ValidationError("Разрешение изображения слишком большое.")
        value.name = f"card{extensions[content_type]}"
        return value


class TrainingAnswerSerializer(serializers.ModelSerializer):
    class Meta:
        model = TrainingAnswer
        fields = ["id", "card", "card_term", "card_translation", "task_type", "user_answer", "correct_answer", "is_correct", "is_skipped", "answered_at"]


class TrainingSessionSerializer(serializers.ModelSerializer):
    answers = TrainingAnswerSerializer(many=True, read_only=True)
    total = serializers.SerializerMethodField()
    correct_count = serializers.SerializerMethodField()
    incorrect_count = serializers.SerializerMethodField()
    skipped_count = serializers.SerializerMethodField()

    class Meta:
        model = TrainingSession
        fields = ["id", "folder", "source_status", "mode", "current_index", "total", "correct_count", "incorrect_count", "skipped_count", "answers", "created_at", "completed_at"]

    def get_total(self, obj): return len(obj.card_order)
    def get_correct_count(self, obj): return sum(1 for answer in obj.answers.all() if answer.is_correct)
    def get_incorrect_count(self, obj): return sum(1 for answer in obj.answers.all() if not answer.is_correct and not answer.is_skipped)
    def get_skipped_count(self, obj): return sum(1 for answer in obj.answers.all() if answer.is_skipped)
