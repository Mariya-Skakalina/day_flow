from datetime import date

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from goals.models import Goal, GoalSubtask
from planner.models import Task


class PlanGoalSubtaskBulkApiTests(APITestCase):
    selected_date = date(2026, 12, 11)

    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)
        self.sql_goal = Goal.objects.create(owner=self.user, title="Освоить SQL")
        self.eng_goal = Goal.objects.create(owner=self.user, title="Английский")
        self.sql_task = GoalSubtask.objects.create(goal=self.sql_goal, title="Задание 1")
        self.eng_task = GoalSubtask.objects.create(goal=self.eng_goal, title="Grammar")

    def csrf_client(self, user=None):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(user or self.user)
        response = client.get(reverse("csrf"))
        return client, response.cookies["csrftoken"].value

    def bulk(self, client, token, ids, day=None):
        return client.post(
            reverse("goal-task-plan-bulk"),
            {"subtask_ids": ids, "date": day or self.selected_date},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

    def test_bulk_plan_from_different_goals_in_one_request(self):
        client, token = self.csrf_client()
        response = self.bulk(client, token, [self.sql_task.pk, self.eng_task.pk])
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["added_count"], 2)
        self.assertEqual(response.data["skipped_ids"], [])
        tasks = Task.objects.filter(owner=self.user, date=self.selected_date)
        self.assertEqual(tasks.count(), 2)
        self.assertEqual({task.title for task in tasks}, {"Задание 1", "Grammar"})
        self.assertEqual({task.goal_subtask_id for task in tasks}, {self.sql_task.pk, self.eng_task.pk})

    def test_bulk_skips_already_planned_without_error(self):
        client, token = self.csrf_client()
        client.post(
            reverse("goal-task-plan"),
            {"subtask_id": self.sql_task.pk, "date": self.selected_date},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        response = self.bulk(client, token, [self.sql_task.pk, self.eng_task.pk])
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["added_count"], 1)
        self.assertEqual(response.data["skipped_ids"], [self.sql_task.pk])
        self.assertEqual(Task.objects.filter(owner=self.user, date=self.selected_date).count(), 2)

    def test_bulk_dedups_ids(self):
        client, token = self.csrf_client()
        response = self.bulk(client, token, [self.sql_task.pk, self.sql_task.pk, self.eng_task.pk])
        self.assertEqual(response.data["added_count"], 2)
        self.assertEqual(Task.objects.filter(owner=self.user, date=self.selected_date).count(), 2)

    def test_bulk_rejects_unavailable_subtasks(self):
        client, token = self.csrf_client()
        group = GoalSubtask.objects.create(goal=self.sql_goal, title="Модуль 1", is_group=True)
        done = GoalSubtask.objects.create(goal=self.sql_goal, title="Готово", is_completed=True)
        archived_goal = Goal.objects.create(owner=self.user, title="Архив", is_archived=True)
        archived_leaf = GoalSubtask.objects.create(goal=archived_goal, title="Из архива")
        foreign = GoalSubtask.objects.create(goal=Goal.objects.create(owner=self.other, title="Чужая"), title="Чужое")
        for bad_id in (group.pk, done.pk, archived_leaf.pk, foreign.pk, 999999):
            response = self.bulk(client, token, [self.sql_task.pk, bad_id])
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, bad_id)
        self.assertFalse(Task.objects.exists())

    def test_bulk_validates_payload(self):
        client, token = self.csrf_client()
        self.assertEqual(self.bulk(client, token, []).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.bulk(client, token, list(range(1, 202))).status_code, status.HTTP_400_BAD_REQUEST)

    def test_completion_syncs_after_bulk_plan(self):
        client, token = self.csrf_client()
        response = self.bulk(client, token, [self.sql_task.pk])
        task_id = response.data["tasks"][0]["id"]
        completed = client.patch(
            reverse("task-detail", args=[task_id]),
            {"is_completed": True},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(completed.status_code, status.HTTP_200_OK)
        self.assertEqual(completed.data["celebration"], "goal")
        self.sql_task.refresh_from_db()
        self.assertTrue(self.sql_task.is_completed)

    def test_bulk_requires_approved_session_and_csrf(self):
        self.assertEqual(
            self.client.post(reverse("goal-task-plan-bulk"), {"subtask_ids": [1], "date": self.selected_date}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        client, _ = self.csrf_client()
        missing_csrf = client.post(
            reverse("goal-task-plan-bulk"),
            {"subtask_ids": [self.sql_task.pk], "date": self.selected_date},
            format="json",
        )
        self.assertEqual(missing_csrf.status_code, status.HTTP_403_FORBIDDEN)
