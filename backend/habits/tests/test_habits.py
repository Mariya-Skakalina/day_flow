from datetime import date, timedelta

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from habits.models import Habit, HabitCompletion


class HabitApiTests(APITestCase):
    selected_date = date(2026, 11, 23)

    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)

    def csrf_client(self, user=None):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(user or self.user)
        response = client.get(reverse("csrf"))
        return client, response.cookies["csrftoken"].value

    def list_url(self, selected_date=None):
        return f'{reverse("habit-list")}?date={selected_date or self.selected_date}'

    def test_habit_crud_and_completion_by_date(self):
        client, token = self.csrf_client()
        created = client.post(self.list_url(), {"title": "  Пить воду  "}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["title"], "Пить воду")
        self.assertFalse(created.data["completed"])
        habit = Habit.objects.get(pk=created.data["id"])
        self.assertEqual(habit.owner, self.user)

        renamed = client.patch(reverse("habit-detail", args=[habit.pk]), {"title": "Стакан воды"}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(renamed.status_code, status.HTTP_200_OK)
        self.assertEqual(renamed.data["title"], "Стакан воды")

        completion_url = reverse("habit-completion", args=[habit.pk])
        completed = client.post(completion_url, {"date": self.selected_date}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(completed.status_code, status.HTTP_200_OK)
        self.assertTrue(completed.data["completed"])
        client.post(completion_url, {"date": self.selected_date}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(HabitCompletion.objects.filter(habit=habit, date=self.selected_date).count(), 1)
        self.assertTrue(client.get(self.list_url()).data[0]["completed"])
        self.assertFalse(client.get(self.list_url(self.selected_date + timedelta(days=1))).data[0]["completed"])

        cleared = client.delete(completion_url, {"date": self.selected_date}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(cleared.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(HabitCompletion.objects.filter(habit=habit, date=self.selected_date).exists())

        deleted = client.delete(reverse("habit-detail", args=[habit.pk]), HTTP_X_CSRFTOKEN=token)
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Habit.objects.filter(pk=habit.pk).exists())

    def test_habits_and_completions_are_isolated_by_owner(self):
        foreign_habit = Habit.objects.create(owner=self.other, title="Чужая привычка")
        client, token = self.csrf_client()
        self.assertEqual(client.get(self.list_url()).data, [])
        detail = reverse("habit-detail", args=[foreign_habit.pk])
        completion = reverse("habit-completion", args=[foreign_habit.pk])
        self.assertEqual(client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(client.patch(detail, {"title": "Взлом"}, format="json", HTTP_X_CSRFTOKEN=token).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(client.post(completion, {"date": self.selected_date}, format="json", HTTP_X_CSRFTOKEN=token).status_code, status.HTTP_404_NOT_FOUND)

    def test_habit_api_requires_approved_session_and_csrf(self):
        self.assertEqual(self.client.get(self.list_url()).status_code, status.HTTP_403_FORBIDDEN)
        pending = User.objects.create_user("pending", "pending@example.com", "password")
        pending_client, pending_token = self.csrf_client(pending)
        denied = pending_client.post(self.list_url(), {"title": "Нет"}, format="json", HTTP_X_CSRFTOKEN=pending_token)
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        client, _ = self.csrf_client()
        missing_csrf = client.post(self.list_url(), {"title": "Нет"}, format="json")
        self.assertEqual(missing_csrf.status_code, status.HTTP_403_FORBIDDEN)

    def test_habit_list_requires_valid_date(self):
        client, _ = self.csrf_client()
        self.assertEqual(client.get(reverse("habit-list")).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(client.get(f'{reverse("habit-list")}?date=wrong').status_code, status.HTTP_400_BAD_REQUEST)
