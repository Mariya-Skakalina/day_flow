from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class DayFlowUserAdmin(UserAdmin):
    list_display = ("username", "email", "status", "is_staff", "is_active", "date_joined")
    list_filter = ("status", "is_staff", "is_active")
    search_fields = ("username", "email", "first_name", "last_name")
    ordering = ("-date_joined",)
    actions = ("approve_users", "reject_users", "block_users")
    fieldsets = UserAdmin.fieldsets + (("DayFlow", {"fields": ("status",)}),)
    add_fieldsets = UserAdmin.add_fieldsets + (("DayFlow", {"fields": ("email", "status")}),)

    @admin.action(description="Одобрить выбранных пользователей")
    def approve_users(self, request, queryset):
        queryset.update(status=User.Status.APPROVED, is_active=True)

    @admin.action(description="Отклонить выбранные заявки")
    def reject_users(self, request, queryset):
        queryset.filter(is_superuser=False).update(status=User.Status.REJECTED, is_active=True)

    @admin.action(description="Заблокировать выбранных пользователей")
    def block_users(self, request, queryset):
        queryset.filter(is_superuser=False).update(status=User.Status.BLOCKED, is_active=False)

