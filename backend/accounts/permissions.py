from rest_framework.permissions import BasePermission

from .models import User


class IsApprovedUser(BasePermission):
    message = "Аккаунт не одобрен или заблокирован."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.status == User.Status.APPROVED
        )

