from datetime import date, timedelta

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from planner.models import RecurrenceSchedule, Task


class TaskApiTests(APITestCase):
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
        return f'{reverse("task-list")}?date={selected_date or self.selected_date}'

    def test_task_crud_for_selected_date(self):
        client, token = self.csrf_client()
        created = client.post(
            reverse("task-list"),
            {"title": "  Подготовить план  ", "date": self.selected_date},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["title"], "Подготовить план")
        task = Task.objects.get(pk=created.data["id"])
        self.assertEqual(task.owner, self.user)

        updated = client.patch(
            reverse("task-detail", args=[task.pk]),
            {"title": "Новый план", "is_completed": True},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertTrue(updated.data["is_completed"])
        self.assertIsNotNone(updated.data["completed_at"])
        task.refresh_from_db()
        self.assertIsNotNone(task.completed_at)

        reopened = client.patch(
            reverse("task-detail", args=[task.pk]),
            {"is_completed": False},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(reopened.status_code, status.HTTP_200_OK)
        self.assertIsNone(reopened.data["completed_at"])

        listed = client.get(self.list_url())
        self.assertEqual([item["id"] for item in listed.data], [task.pk])
        self.assertEqual(client.get(self.list_url(self.selected_date + timedelta(days=1))).data, [])

        deleted = client.delete(reverse("task-detail", args=[task.pk]), HTTP_X_CSRFTOKEN=token)
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Task.objects.filter(pk=task.pk).exists())

    def test_tasks_are_isolated_by_owner(self):
        foreign_task = Task.objects.create(owner=self.other, title="Чужая задача", date=self.selected_date)
        client, token = self.csrf_client()
        self.assertEqual(client.get(self.list_url()).data, [])
        detail = reverse("task-detail", args=[foreign_task.pk])
        self.assertEqual(client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(client.patch(detail, {"title": "Взлом"}, format="json", HTTP_X_CSRFTOKEN=token).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(client.delete(detail, HTTP_X_CSRFTOKEN=token).status_code, status.HTTP_404_NOT_FOUND)

    def test_task_api_requires_approved_session_and_csrf(self):
        self.assertEqual(self.client.get(self.list_url()).status_code, status.HTTP_403_FORBIDDEN)
        pending = User.objects.create_user("pending", "pending@example.com", "password")
        pending_client, pending_token = self.csrf_client(pending)
        denied = pending_client.post(reverse("task-list"), {"title": "Нет", "date": self.selected_date}, format="json", HTTP_X_CSRFTOKEN=pending_token)
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        client, _ = self.csrf_client()
        missing_csrf = client.post(reverse("task-list"), {"title": "Нет", "date": self.selected_date}, format="json")
        self.assertEqual(missing_csrf.status_code, status.HTTP_403_FORBIDDEN)

    def test_task_list_requires_valid_date(self):
        client, _ = self.csrf_client()
        self.assertEqual(client.get(reverse("task-list")).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(client.get(f'{reverse("task-list")}?date=not-a-date').status_code, status.HTTP_400_BAD_REQUEST)


class RecurringTaskApiTests(APITestCase):
    start = date(2026, 11, 24)

    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.user)
        self.token = self.client.get(reverse("csrf")).cookies["csrftoken"].value

    def tasks(self, value):
        return self.client.get(f'{reverse("task-list")}?date={value}')

    def create(self, **overrides):
        payload = {"title": "Повторить английский", "date": self.start, "repeat_type": "daily", **overrides}
        return self.client.post(reverse("task-list"), payload, format="json", HTTP_X_CSRFTOKEN=self.token)

    def patch(self, task_id, payload):
        return self.client.patch(
            reverse("task-detail", args=[task_id]), payload, format="json", HTTP_X_CSRFTOKEN=self.token,
        )

    def delete(self, task_id, scope="single"):
        return self.client.delete(
            f'{reverse("task-detail", args=[task_id])}?scope={scope}', HTTP_X_CSRFTOKEN=self.token,
        )

    def test_daily_recurrence_is_materialized_only_for_requested_dates_without_duplicates(self):
        created = self.create()
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        next_date = self.start + timedelta(days=1)
        first = self.tasks(next_date)
        second = self.tasks(next_date)
        self.assertEqual(len(first.data), 1)
        self.assertEqual(first.data, second.data)
        self.assertEqual(Task.objects.filter(recurrence_id=created.data["recurrence_id"], date=next_date).count(), 1)
        self.assertEqual(Task.objects.filter(recurrence_id=created.data["recurrence_id"]).count(), 2)

    def test_selected_weekdays_and_interval_days(self):
        weekdays = self.create(title="Английский", repeat_type="weekdays", repeat_weekdays=[1, 3, 5])
        self.assertEqual(weekdays.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(self.tasks(date(2026, 11, 26)).data), 1)
        self.assertEqual(self.tasks(date(2026, 11, 25)).data, [])

        interval = self.create(title="Мыть голову", repeat_type="interval_days", repeat_interval=2)
        self.assertEqual(interval.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(self.tasks(date(2026, 11, 26)).data), 2)
        self.assertEqual(self.tasks(date(2026, 11, 27)).data, [])

    def test_monthly_recurrence_uses_last_day_of_short_month(self):
        created = self.create(title="Оплатить", date=date(2027, 1, 31), repeat_type="monthly")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        february = self.tasks(date(2027, 2, 28))
        self.assertEqual([item["title"] for item in february.data], ["Оплатить"])

    def test_instances_have_independent_completion_and_allow_backdated_completion(self):
        first = self.create().data
        second = self.tasks(self.start + timedelta(days=1)).data[0]
        completed = self.patch(first["id"], {"is_completed": True})
        self.assertEqual(completed.data["celebration"], "task")
        self.assertTrue(completed.data["is_completed"])
        self.assertFalse(self.tasks(self.start + timedelta(days=1)).data[0]["is_completed"])

        historical = self.patch(second["id"], {"is_completed": True})
        self.assertTrue(historical.data["is_completed"])

    def test_edit_single_occurrence_does_not_change_series(self):
        self.create()
        current = self.tasks(self.start + timedelta(days=1)).data[0]
        updated = self.patch(current["id"], {"title": "Только сегодня", "scope": "single"})
        self.assertEqual(updated.data["title"], "Только сегодня")
        self.assertEqual(self.tasks(self.start + timedelta(days=2)).data[0]["title"], "Повторить английский")

    def test_edit_future_splits_schedule_and_preserves_completed_history(self):
        original = self.create().data
        self.patch(original["id"], {"is_completed": True})
        split_task = self.tasks(self.start + timedelta(days=1)).data[0]
        updated = self.patch(split_task["id"], {
            "title": "Новый ритм", "scope": "future", "repeat_type": "interval_days", "repeat_interval": 2,
        })
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(self.tasks(self.start + timedelta(days=2)).data, [])
        self.assertEqual(self.tasks(self.start + timedelta(days=3)).data[0]["title"], "Новый ритм")
        historical = Task.objects.get(pk=original["id"])
        self.assertTrue(historical.is_completed)
        self.assertFalse(historical.is_cancelled)

    def test_delete_single_occurrence_and_all_future(self):
        self.create()
        tomorrow = self.tasks(self.start + timedelta(days=1)).data[0]
        self.assertEqual(self.delete(tomorrow["id"]).status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.tasks(self.start + timedelta(days=1)).data, [])
        self.assertEqual(len(self.tasks(self.start + timedelta(days=2)).data), 1)

        future = self.tasks(self.start + timedelta(days=3)).data[0]
        self.assertEqual(self.delete(future["id"], "future").status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.tasks(self.start + timedelta(days=4)).data, [])

    def test_stop_recurrence_keeps_selected_occurrence_and_stops_future(self):
        self.create()
        selected = self.tasks(self.start + timedelta(days=1)).data[0]
        stopped = self.patch(selected["id"], {"scope": "future", "repeat_type": "none"})
        self.assertEqual(stopped.status_code, status.HTTP_200_OK)
        self.assertIsNone(stopped.data["recurrence_id"])
        self.assertEqual(self.tasks(self.start + timedelta(days=2)).data, [])

    def test_calendar_progress_uses_instances_and_excludes_cancelled_tasks(self):
        created = self.create().data
        second = self.tasks(self.start + timedelta(days=1)).data[0]
        self.patch(created["id"], {"is_completed": True})
        self.delete(second["id"])
        progress = self.client.get(f'{reverse("calendar-progress")}?month=2026-11')
        rows = {row["date"]: row for row in progress.data}
        self.assertEqual(rows[self.start.isoformat()]["progress"], 100)
        self.assertNotIn((self.start + timedelta(days=1)).isoformat(), rows)

    def test_recurrences_are_isolated_by_owner(self):
        own = self.create().data
        foreign_schedule = RecurrenceSchedule.objects.create(
            owner=self.other, title="Чужая", frequency="daily", start_date=self.start,
        )
        Task.objects.create(owner=self.other, title="Чужая", date=self.start, recurrence=foreign_schedule)
        listed = self.tasks(self.start)
        self.assertEqual([item["id"] for item in listed.data], [own["id"]])
        foreign = foreign_schedule.instances.get()
        self.assertEqual(self.patch(foreign.pk, {"is_completed": True}).status_code, status.HTTP_404_NOT_FOUND)
