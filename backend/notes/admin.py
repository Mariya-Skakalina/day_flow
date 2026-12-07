from django.contrib import admin

from .models import Note, NoteFolder, NoteImage, NoteTag


@admin.register(Note)
class NoteAdmin(admin.ModelAdmin):
    list_display = ["title", "owner", "state", "color", "is_pinned", "updated_at"]
    list_filter = ["state", "color", "is_pinned"]
    search_fields = ["title", "plain_text", "owner__email"]


admin.site.register(NoteTag)
admin.site.register(NoteFolder)
admin.site.register(NoteImage)
