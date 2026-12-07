from django.contrib import admin

from .models import LeisureItem, LeisureTag


@admin.register(LeisureTag)
class LeisureTagAdmin(admin.ModelAdmin):
    list_display = ("name", "owner", "created_at")
    search_fields = ("name", "owner__username", "owner__email")


@admin.register(LeisureItem)
class LeisureItemAdmin(admin.ModelAdmin):
    list_display = ("title", "owner", "format", "status", "rating", "is_favorite", "created_at")
    list_filter = ("format", "status", "is_favorite")
    search_fields = ("title", "country", "owner__username", "owner__email")
    filter_horizontal = ("tags",)
