from django.core.cache import cache
from django.conf import settings
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class AuthenticationTests(APITestCase):
    password = "SafePassphrase!548"

    def setUp(self):
        cache.clear()

    def csrf_client(self):
        client = APIClient(enforce_csrf_checks=True)
        response = client.get(reverse("csrf"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        token = response.cookies["csrftoken"].value
        return client, token

    def registration_payload(self):
        return {
            "username": "maria",
            "email": "maria@example.com",
            "password": self.password,
            "password_confirm": self.password,
        }

    def register(self, **overrides):
        payload = self.registration_payload()
        payload.update(overrides)
        client, token = self.csrf_client()
        return client.post(reverse("register"), payload, format="json", HTTP_X_CSRFTOKEN=token)

    def test_registration_creates_pending_non_admin_user(self):
        response = self.register(status="approved", is_staff=True)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(email="maria@example.com")
        self.assertEqual(user.status, User.Status.PENDING)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertTrue(user.check_password(self.password))

    def test_email_is_unique_ignoring_case(self):
        self.register(email="Maria@Example.com")
        response = self.register(username="other", email="MARIA@example.com")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_registration_requires_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        response = client.post(
            reverse("register"),
            {"username": "maria", "email": "maria@example.com", "password": self.password, "password_confirm": self.password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_csrf_endpoint_sets_readable_samesite_cookie(self):
        client = APIClient(enforce_csrf_checks=True)
        response = client.get(reverse("csrf"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["csrfToken"])
        cookie = response.cookies["csrftoken"]
        self.assertEqual(cookie["samesite"], "Lax")
        self.assertEqual(cookie["httponly"], "")

    def test_registration_rejects_cookie_without_csrf_header(self):
        client, _ = self.csrf_client()
        response = client.post(reverse("register"), self.registration_payload(), format="json")

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_login_requires_csrf_header(self):
        user = User.objects.create_user("approved", "approved@example.com", self.password, status=User.Status.APPROVED)
        client, _ = self.csrf_client()
        response = client.post(
            reverse("login"),
            {"identifier": user.email, "password": self.password},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_registration_rejects_weak_password(self):
        response = self.register(password="password", password_confirm="password")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username="maria").exists())

    def test_pending_user_cannot_login_or_access_me(self):
        self.register()
        client, token = self.csrf_client()
        response = client.post(reverse("login"), {"identifier": "maria@example.com", "password": self.password}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data["status"], User.Status.PENDING)
        self.assertEqual(client.get(reverse("me")).status_code, status.HTTP_403_FORBIDDEN)

    def test_approved_user_can_login_and_logout(self):
        user = User.objects.create_user("approved", "approved@example.com", self.password, status=User.Status.APPROVED)
        client, token = self.csrf_client()
        response = client.post(reverse("login"), {"identifier": user.email, "password": self.password}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["csrfToken"])
        session_cookie = client.cookies[settings.SESSION_COOKIE_NAME]
        self.assertEqual(int(session_cookie["max-age"]), settings.SESSION_COOKIE_AGE)
        self.assertTrue(session_cookie["expires"])
        self.assertEqual(session_cookie["path"], "/")
        self.assertEqual(session_cookie["samesite"], "Lax")
        self.assertTrue(session_cookie["httponly"])
        self.assertFalse(settings.SESSION_EXPIRE_AT_BROWSER_CLOSE)
        self.assertEqual(client.get(reverse("me")).status_code, status.HTTP_200_OK)
        rotated_token = client.cookies["csrftoken"].value
        self.assertNotEqual(rotated_token, token)
        response = client.post(reverse("logout"), {}, format="json", HTTP_X_CSRFTOKEN=rotated_token)
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(client.get(reverse("me")).status_code, status.HTTP_403_FORBIDDEN)

    def test_registration_approval_and_login_flow(self):
        client, token = self.csrf_client()
        registration = client.post(
            reverse("register"),
            self.registration_payload(),
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(registration.status_code, status.HTTP_201_CREATED)

        user = User.objects.get(email="maria@example.com")
        self.assertEqual(user.status, User.Status.PENDING)
        pending_login = client.post(
            reverse("login"),
            {"identifier": user.email, "password": self.password},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(pending_login.status_code, status.HTTP_403_FORBIDDEN)

        user.status = User.Status.APPROVED
        user.save(update_fields=["status"])
        approved_login = client.post(
            reverse("login"),
            {"identifier": user.email, "password": self.password},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(approved_login.status_code, status.HTTP_200_OK)
        self.assertIn("sessionid", client.cookies)
        self.assertNotEqual(client.cookies["csrftoken"].value, token)
        self.assertEqual(client.get(reverse("me")).status_code, status.HTTP_200_OK)

    def test_anonymous_user_cannot_access_protected_api(self):
        self.assertEqual(self.client.get(reverse("me")).status_code, status.HTTP_403_FORBIDDEN)

    def test_status_check_requires_valid_credentials(self):
        self.register()
        client, token = self.csrf_client()
        good = client.post(reverse("application-status"), {"identifier": "maria", "password": self.password}, format="json", HTTP_X_CSRFTOKEN=token)
        bad = client.post(reverse("application-status"), {"identifier": "maria", "password": "wrong"}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(good.status_code, status.HTTP_200_OK)
        self.assertEqual(good.data["status"], User.Status.PENDING)
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

    def test_superuser_is_approved_by_manager(self):
        admin = User.objects.create_superuser("admin", "admin@example.com", self.password)
        self.assertEqual(admin.status, User.Status.APPROVED)
        self.assertTrue(admin.is_staff)
        self.assertTrue(admin.is_superuser)

    def test_appearance_setting_is_csrf_protected_persisted_and_isolated(self):
        owner = User.objects.create_user("owner", "owner@example.com", self.password, status=User.Status.APPROVED)
        other = User.objects.create_user("other", "other@example.com", self.password, status=User.Status.APPROVED)
        client, token = self.csrf_client()
        client.force_login(owner)
        url = reverse("appearance-settings")
        self.assertEqual(client.patch(url, {"completion_marker_style": "heart"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        response = client.patch(url, {"completion_marker_style": "heart", "local_date": "2026-11-25"}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["resolved_marker_style"], "heart")
        owner.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual(owner.completion_marker_style, "heart")
        self.assertEqual(other.completion_marker_style, "square")

    def test_random_daily_marker_is_stable_and_does_not_repeat_next_day(self):
        user = User.objects.create_user("random", "random@example.com", self.password, status=User.Status.APPROVED, completion_marker_style="random_daily")
        client = APIClient()
        client.force_login(user)
        first = client.get(reverse("appearance-settings"), {"date": "2026-11-25"})
        repeated = client.get(reverse("appearance-settings"), {"date": "2026-11-25"})
        next_day = client.get(reverse("appearance-settings"), {"date": "2026-11-26"})
        self.assertEqual(first.data["resolved_marker_style"], repeated.data["resolved_marker_style"])
        self.assertNotEqual(first.data["resolved_marker_style"], next_day.data["resolved_marker_style"])
        self.assertEqual(first.data["completion_marker_style"], "random_daily")
