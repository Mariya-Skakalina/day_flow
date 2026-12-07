from datetime import date

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from goals.models import Goal, GoalSubtask
from planner.models import Task


class GoalApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.user)
        self.token = self.client.get(reverse("csrf")).cookies["csrftoken"].value

    def post(self, url, data=None):
        return self.client.post(url, data or {}, format="json", HTTP_X_CSRFTOKEN=self.token)

    def patch(self, url, data):
        return self.client.patch(url, data, format="json", HTTP_X_CSRFTOKEN=self.token)

    def delete(self, url):
        return self.client.delete(url, HTTP_X_CSRFTOKEN=self.token)

    def create_goal(self, title="Новая цель"):
        response = self.post(reverse("goal-list"), {"title": title})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return Goal.objects.get(pk=response.data["id"])

    def add_subtask(self, goal, title="Первый шаг"):
        response = self.post(reverse("goal-subtask-create", args=[goal.pk]), {"title": title})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return GoalSubtask.objects.filter(goal=goal).latest("id"), response

    def test_goal_and_subtask_crud_with_owner_isolation(self):
        goal = self.create_goal("  Выучить испанский  ")
        self.assertEqual(goal.title, "Выучить испанский")
        subtask, _ = self.add_subtask(goal, "  Первый урок  ")
        self.assertEqual(subtask.title, "Первый урок")

        renamed = self.patch(reverse("goal-detail", args=[goal.pk]), {"title": "Испанский B1"})
        self.assertEqual(renamed.status_code, status.HTTP_200_OK)
        renamed_subtask = self.patch(reverse("goal-subtask-detail", args=[subtask.pk]), {"title": "Урок 1"})
        self.assertEqual(renamed_subtask.status_code, status.HTTP_200_OK)

        foreign = Goal.objects.create(owner=self.other, title="Чужая цель")
        self.assertEqual(self.client.get(reverse("goal-detail", args=[foreign.pk])).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.patch(reverse("goal-detail", args=[foreign.pk]), {"title": "Нет"}).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.post(reverse("goal-subtask-create", args=[foreign.pk]), {"title": "Нет"}).status_code, status.HTTP_404_NOT_FOUND)

        self.assertEqual(self.delete(reverse("goal-subtask-detail", args=[subtask.pk])).status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.delete(reverse("goal-detail", args=[goal.pk])).status_code, status.HTTP_204_NO_CONTENT)

    def test_empty_goal_requires_explicit_completion(self):
        goal = self.create_goal("Цель без шагов")
        self.assertFalse(goal.is_archived)
        completed = self.post(reverse("goal-complete", args=[goal.pk]))
        self.assertEqual(completed.status_code, status.HTTP_200_OK)
        self.assertEqual(completed.data["celebration"], "goal")
        goal.refresh_from_db()
        self.assertTrue(goal.is_archived)
        self.assertIsNotNone(goal.completed_at)
        self.assertEqual(completed.data["goal"]["progress"], 100)

    def test_subtask_can_be_planned_on_multiple_dates_but_not_twice_on_one_date(self):
        goal = self.create_goal()
        subtask, _ = self.add_subtask(goal)
        first_date = date(2026, 11, 24)
        second_date = date(2026, 11, 25)
        first = self.post(reverse("goal-task-plan"), {"subtask_id": subtask.pk, "date": first_date})
        second = self.post(reverse("goal-task-plan"), {"subtask_id": subtask.pk, "date": second_date})
        duplicate = self.post(reverse("goal-task-plan"), {"subtask_id": subtask.pk, "date": first_date})
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Task.objects.filter(goal_subtask=subtask).count(), 2)
        self.assertFalse(subtask.is_completed)

        available_first = self.client.get(f'{reverse("goal-subtask-available")}?date={first_date}')
        available_new = self.client.get(f'{reverse("goal-subtask-available")}?date=2026-11-26')
        self.assertEqual(available_first.data, [])
        self.assertEqual(available_new.data[0]["id"], subtask.pk)

    def test_completing_linked_day_entry_synchronizes_all_dates_and_archives_goal(self):
        goal = self.create_goal()
        subtask, _ = self.add_subtask(goal)
        dates = [date(2026, 11, 20), date(2026, 11, 24), date(2026, 12, 1)]
        tasks = [Task.objects.create(owner=self.user, goal_subtask=subtask, title=subtask.title, date=value) for value in dates]

        completed = self.patch(reverse("task-detail", args=[tasks[1].pk]), {"is_completed": True})
        self.assertEqual(completed.status_code, status.HTTP_200_OK)
        self.assertEqual(completed.data["celebration"], "goal")
        self.assertCountEqual(completed.data["affected_dates"], [value.isoformat() for value in dates])
        subtask.refresh_from_db()
        goal.refresh_from_db()
        self.assertTrue(subtask.is_completed)
        self.assertIsNotNone(subtask.completed_at)
        self.assertTrue(goal.is_archived)
        self.assertIsNotNone(goal.completed_at)
        self.assertFalse(Task.objects.filter(goal_subtask=subtask, is_completed=False).exists())

        november = self.client.get(f'{reverse("calendar-progress")}?month=2026-11')
        december = self.client.get(f'{reverse("calendar-progress")}?month=2026-12')
        self.assertTrue(all(item["progress"] == 100 for item in november.data))
        self.assertEqual(december.data[0]["progress"], 100)

        repeated = self.post(reverse("goal-subtask-complete", args=[subtask.pk]))
        self.assertIsNone(repeated.data["celebration"])

    def test_last_subtask_archives_goal_and_returns_only_large_celebration(self):
        goal = self.create_goal()
        first, _ = self.add_subtask(goal, "Первый шаг")
        second, _ = self.add_subtask(goal, "Последний шаг")

        first_result = self.post(reverse("goal-subtask-complete", args=[first.pk]))
        self.assertEqual(first_result.data["celebration"], "task")
        self.assertFalse(first_result.data["goal"]["is_archived"])
        self.assertEqual(first_result.data["goal"]["progress"], 50)

        final_result = self.post(reverse("goal-subtask-complete", args=[second.pk]))
        self.assertEqual(final_result.data["celebration"], "goal")
        self.assertTrue(final_result.data["goal"]["is_archived"])
        self.assertEqual(final_result.data["goal"]["progress"], 100)

    def test_adding_subtask_to_archive_reactivates_and_preserves_history(self):
        goal = self.create_goal()
        completed_subtask, _ = self.add_subtask(goal, "Готовый шаг")
        self.post(reverse("goal-subtask-complete", args=[completed_subtask.pk]))
        goal.refresh_from_db()
        self.assertTrue(goal.is_archived)

        new_subtask, response = self.add_subtask(goal, "Новый шаг")
        self.assertTrue(response.data["reactivated"])
        goal.refresh_from_db()
        completed_subtask.refresh_from_db()
        self.assertFalse(goal.is_archived)
        self.assertIsNone(goal.completed_at)
        self.assertTrue(completed_subtask.is_completed)
        self.assertEqual(response.data["goal"]["progress"], 50)

        repeated_completion = self.post(reverse("goal-subtask-complete", args=[new_subtask.pk]))
        self.assertEqual(repeated_completion.data["celebration"], "goal")
        self.assertTrue(repeated_completion.data["goal"]["is_archived"])

    def test_goal_api_requires_approved_session_and_csrf(self):
        anonymous = APIClient(enforce_csrf_checks=True)
        self.assertEqual(anonymous.get(reverse("goal-list")).status_code, status.HTTP_403_FORBIDDEN)
        missing_csrf = self.client.post(reverse("goal-list"), {"title": "Нет"}, format="json")
        self.assertEqual(missing_csrf.status_code, status.HTTP_403_FORBIDDEN)

        pending = User.objects.create_user("pending", "pending@example.com", "password")
        pending_client = APIClient(enforce_csrf_checks=True)
        pending_client.force_login(pending)
        pending_token = pending_client.get(reverse("csrf")).cookies["csrftoken"].value
        denied = pending_client.post(reverse("goal-list"), {"title": "Нет"}, format="json", HTTP_X_CSRFTOKEN=pending_token)
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
