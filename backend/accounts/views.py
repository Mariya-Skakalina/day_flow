from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.hashers import check_password, make_password
from django.db.models import Q
from django.middleware.csrf import get_token
from django.utils.dateparse import parse_date
from django.utils.decorators import method_decorator
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import User
from .serializers import AppearanceSettingsSerializer, CredentialsSerializer, RegisterSerializer, UserSerializer


MARKER_STYLES = [
    User.CompletionMarkerStyle.SQUARE, User.CompletionMarkerStyle.CIRCLE,
    User.CompletionMarkerStyle.HEART, User.CompletionMarkerStyle.STAR,
    User.CompletionMarkerStyle.FLOWER, User.CompletionMarkerStyle.LEAF,
    User.CompletionMarkerStyle.SUN, User.CompletionMarkerStyle.MOON,
    User.CompletionMarkerStyle.BUTTERFLY, User.CompletionMarkerStyle.SNOWFLAKE,
    User.CompletionMarkerStyle.CLOUD,
]
MARKER_COLORS = {
    "square": "#789652", "circle": "#8b77aa", "heart": "#c98291", "star": "#c69a4b",
    "flower": "#b477a7", "leaf": "#739351", "sun": "#d69b45", "moon": "#8179a9",
    "butterfly": "#aa79a8", "snowflake": "#729aab", "cloud": "#8b96a3",
}


def resolved_marker(user, local_date):
    selected = user.completion_marker_style
    if selected != User.CompletionMarkerStyle.RANDOM_DAILY:
        return selected
    # A user-specific affine sequence is deterministic on every device and,
    # because the step is never zero modulo 11, cannot repeat on adjacent days.
    offset = (user.pk * 7 + 3) % len(MARKER_STYLES)
    step = (user.pk % (len(MARKER_STYLES) - 1)) + 1
    return MARKER_STYLES[(offset + local_date.toordinal() * step) % len(MARKER_STYLES)]


def appearance_payload(user, request):
    raw_date = request.query_params.get("date") or request.data.get("local_date")
    local_date = parse_date(raw_date) if raw_date else timezone.localdate()
    if local_date is None:
        local_date = timezone.localdate()
    resolved = resolved_marker(user, local_date)
    return {
        "completion_marker_style": user.completion_marker_style,
        "resolved_marker_style": resolved,
        "resolved_marker_color": MARKER_COLORS[resolved],
        "local_date": local_date.isoformat(),
    }


def credential_user(serializer):
    identifier = serializer.validated_data["identifier"].strip()
    password = serializer.validated_data["password"]
    matched_user = User.objects.filter(Q(username__iexact=identifier) | Q(email__iexact=identifier)).first()
    if matched_user is None:
        check_password(password, make_password(None))
        return None
    return matched_user if matched_user.check_password(password) else None


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({"csrfToken": get_token(request)})


class AppearanceSettingsView(APIView):
    def get(self, request):
        return Response(appearance_payload(request.user, request))

    def patch(self, request):
        serializer = AppearanceSettingsSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(appearance_payload(request.user, request))


@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "register"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {"detail": "Заявка отправлена.", "status": user.status},
            status=status.HTTP_201_CREATED,
        )


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "login"

    def post(self, request):
        serializer = CredentialsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = credential_user(serializer)
        if user is None:
            return Response({"detail": "Неверный логин или пароль."}, status=status.HTTP_400_BAD_REQUEST)
        if user.status != User.Status.APPROVED:
            return Response(
                {"detail": "Доступ ещё не одобрен.", "status": user.status},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not user.is_active:
            return Response({"detail": "Аккаунт заблокирован."}, status=status.HTTP_403_FORBIDDEN)
        authenticated_user = authenticate(request, username=user.username, password=serializer.validated_data["password"])
        if authenticated_user is None:
            return Response({"detail": "Вход недоступен."}, status=status.HTTP_403_FORBIDDEN)
        login(request, authenticated_user)
        response_data = UserSerializer(authenticated_user).data
        response_data["csrfToken"] = get_token(request)
        return Response(response_data)


@method_decorator(csrf_protect, name="dispatch")
class ApplicationStatusView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "status"

    def post(self, request):
        serializer = CredentialsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = credential_user(serializer)
        if user is None:
            return Response({"detail": "Неверные данные."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"status": user.status})


class MeView(APIView):
    def get(self, request):
        return Response(UserSerializer(request.user).data)


@method_decorator(csrf_protect, name="dispatch")
class LogoutView(APIView):
    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)
