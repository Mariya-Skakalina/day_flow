import django.db.models.deletion
import leisure.models
from django.conf import settings
from django.db import migrations, models
from django.db.models.functions import Lower


class Migration(migrations.Migration):
    initial = True
    dependencies = [migrations.swappable_dependency(settings.AUTH_USER_MODEL)]

    operations = [
        migrations.CreateModel(
            name="LeisureTag",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=50, verbose_name="название")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="создано")),
                ("owner", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="leisure_tags", to=settings.AUTH_USER_MODEL)),
            ],
            options={"verbose_name": "тег отдыха", "verbose_name_plural": "теги отдыха", "ordering": [Lower("name"), "id"]},
        ),
        migrations.CreateModel(
            name="LeisureItem",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("title", models.CharField(max_length=220, verbose_name="название")),
                ("alternative_names", models.JSONField(blank=True, default=list, verbose_name="альтернативные названия")),
                ("cover", models.ImageField(blank=True, null=True, upload_to=leisure.models.leisure_cover_path, verbose_name="обложка")),
                ("format", models.CharField(blank=True, choices=[("drama", "Дорама"), ("vertical", "Вертикалка"), ("series", "Сериал"), ("movie", "Фильм"), ("anime", "Аниме"), ("other", "Другое")], max_length=16, verbose_name="формат")),
                ("country", models.CharField(blank=True, max_length=100, verbose_name="страна")),
                ("release_year", models.PositiveSmallIntegerField(blank=True, null=True, verbose_name="год выхода")),
                ("description", models.TextField(blank=True, verbose_name="описание")),
                ("status", models.CharField(choices=[("unwatched", "Не просмотрено"), ("planned", "В планах"), ("watching", "Смотрю"), ("watched", "Просмотрено"), ("dropped", "Брошено"), ("awaiting", "Ожидаю продолжения")], db_index=True, default="unwatched", max_length=16, verbose_name="статус просмотра")),
                ("total_episodes", models.PositiveIntegerField(blank=True, null=True, verbose_name="количество серий")),
                ("current_episode", models.PositiveIntegerField(blank=True, null=True, verbose_name="текущая серия")),
                ("rating", models.PositiveSmallIntegerField(blank=True, db_index=True, null=True, verbose_name="личная оценка")),
                ("watch_links", models.JSONField(blank=True, default=list, verbose_name="ссылки на просмотр")),
                ("comment", models.TextField(blank=True, verbose_name="личный комментарий")),
                ("is_favorite", models.BooleanField(db_index=True, default=False, verbose_name="в избранном")),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True, verbose_name="добавлено")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="изменено")),
                ("owner", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="leisure_items", to=settings.AUTH_USER_MODEL)),
                ("tags", models.ManyToManyField(blank=True, related_name="items", to="leisure.leisuretag")),
            ],
            options={"verbose_name": "произведение для отдыха", "verbose_name_plural": "произведения для отдыха", "ordering": ["-created_at", "-id"]},
        ),
        migrations.AddConstraint(
            model_name="leisuretag",
            constraint=models.UniqueConstraint(Lower("name"), models.F("owner"), name="unique_leisure_tag_per_owner_ci"),
        ),
        migrations.AddIndex(
            model_name="leisureitem",
            index=models.Index(fields=["owner", "status", "created_at"], name="leisure_owner_status_idx"),
        ),
        migrations.AddIndex(
            model_name="leisureitem",
            index=models.Index(fields=["owner", "is_favorite"], name="leisure_owner_fav_idx"),
        ),
    ]
