from django.contrib import admin

from .models import LanguageCard, LanguageFolder, TrainingAnswer, TrainingSession


@admin.register(LanguageFolder)
class LanguageFolderAdmin(admin.ModelAdmin):
    list_display = ("name", "owner", "created_at")
    search_fields = ("name", "owner__username", "owner__email")


@admin.register(LanguageCard)
class LanguageCardAdmin(admin.ModelAdmin):
    list_display = ("term", "translation", "folder", "status", "updated_at")
    list_filter = ("status",)
    search_fields = ("term", "translation", "folder__name")


admin.site.register(TrainingSession)
admin.site.register(TrainingAnswer)
