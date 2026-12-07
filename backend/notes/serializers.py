from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers

from .models import Note, NoteFolder, NoteImage, NoteTag
from .sanitization import sanitize_note_html


class NoteSerializer(serializers.ModelSerializer):
    tags = serializers.ListField(child=serializers.CharField(max_length=40), required=False, write_only=True)
    excerpt = serializers.SerializerMethodField()

    class Meta:
        model = Note
        fields = [
            "id", "title", "content", "excerpt", "color", "is_pinned", "state", "tags", "folder",
            "deleted_at", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "excerpt", "deleted_at", "created_at", "updated_at"]
        extra_kwargs = {"title": {"allow_blank": True, "required": False}, "content": {"allow_blank": True, "required": False}}

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["tags"] = list(instance.tags.values_list("name", flat=True))
        return data

    def get_excerpt(self, obj):
        return obj.plain_text[:180]

    def validate_title(self, value):
        return value.strip()

    def validate_tags(self, values):
        cleaned = []
        seen = set()
        for value in values:
            name = value.strip().lstrip("#")
            if not name:
                continue
            key = name.casefold()
            if key not in seen:
                cleaned.append(name)
                seen.add(key)
        if len(cleaned) > 12:
            raise serializers.ValidationError("У заметки может быть не больше 12 тегов.")
        return cleaned

    def validate_content(self, value):
        return sanitize_note_html(value)[0]

    def validate_folder(self, value):
        if value is not None and value.owner_id != self.context["request"].user.id:
            raise serializers.ValidationError("Папка не найдена.")
        return value

    def set_tags(self, note, names):
        tags = []
        for name in names:
            existing = NoteTag.objects.filter(owner=note.owner, name__iexact=name).first()
            if existing:
                tags.append(existing)
                continue
            try:
                with transaction.atomic():
                    tags.append(NoteTag.objects.create(owner=note.owner, name=name))
            except IntegrityError:
                tags.append(NoteTag.objects.get(owner=note.owner, name__iexact=name))
        note.tags.set(tags)

    @transaction.atomic
    def create(self, validated_data):
        names = validated_data.pop("tags", [])
        content = validated_data.get("content", "")
        validated_data["plain_text"] = sanitize_note_html(content)[1]
        note = super().create(validated_data)
        self.set_tags(note, names)
        return note

    @transaction.atomic
    def update(self, instance, validated_data):
        names = validated_data.pop("tags", None)
        if "content" in validated_data:
            validated_data["plain_text"] = sanitize_note_html(validated_data["content"])[1]
        next_state = validated_data.get("state")
        if next_state == Note.State.TRASHED:
            validated_data["deleted_at"] = timezone.now()
            validated_data["is_pinned"] = False
        elif next_state in {Note.State.ACTIVE, Note.State.ARCHIVED}:
            validated_data["deleted_at"] = None
        note = super().update(instance, validated_data)
        if names is not None:
            self.set_tags(note, names)
        return note


class NoteImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = NoteImage
        fields = ["id", "image", "url", "created_at"]
        read_only_fields = ["id", "url", "created_at"]
        extra_kwargs = {"image": {"write_only": True}}

    def validate_image(self, value):
        if value.size > 5 * 1024 * 1024:
            raise serializers.ValidationError("Размер изображения не должен превышать 5 МБ.")
        content_type = getattr(value, "content_type", "")
        extensions = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}
        if content_type not in extensions:
            raise serializers.ValidationError("Поддерживаются JPEG, PNG, WebP и GIF.")
        image = getattr(value, "image", None)
        if image and image.width * image.height > 24_000_000:
            raise serializers.ValidationError("Разрешение изображения слишком большое.")
        value.name = f"upload{extensions[content_type]}"
        return value

    def get_url(self, obj):
        return obj.image.url


class NoteFolderSerializer(serializers.ModelSerializer):
    note_count = serializers.IntegerField(read_only=True, default=0)
    child_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = NoteFolder
        fields = ["id", "name", "parent", "note_count", "child_count", "created_at", "updated_at"]
        read_only_fields = ["id", "note_count", "child_count", "created_at", "updated_at"]

    def validate_name(self, value):
        value = " ".join(value.strip().split())
        if not value:
            raise serializers.ValidationError("Введите название папки.")
        return value

    def validate_parent(self, value):
        if value is None:
            return value
        owner = self.context["request"].user
        if value.owner_id != owner.id:
            raise serializers.ValidationError("Родительская папка не найдена.")
        if value.parent_id is not None:
            raise serializers.ValidationError("Можно создать только один уровень подпапок.")
        if self.instance and value.pk == self.instance.pk:
            raise serializers.ValidationError("Папка не может находиться внутри себя.")
        return value

    def validate(self, attrs):
        owner = self.context["request"].user
        parent = attrs.get("parent", getattr(self.instance, "parent", None))
        name = attrs.get("name", getattr(self.instance, "name", ""))
        duplicate = NoteFolder.objects.filter(owner=owner, parent=parent, name__iexact=name)
        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)
            if self.instance.children.exists() and parent is not None:
                raise serializers.ValidationError({"parent": "Основную папку с подпапками нельзя превратить в подпапку."})
        if duplicate.exists():
            raise serializers.ValidationError({"name": "Папка с таким названием уже существует на этом уровне."})
        return attrs
