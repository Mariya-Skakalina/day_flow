from datetime import date

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from goals.models import Goal, GoalSubtask
from planner.models import Task


class GoalTreeApiTests(APITestCase):
    selected_date = date(2026, 12, 11)

    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)
        self.goal = Goal.objects.create(owner=self.user, title="Освоить SQL")

    def csrf_client(self, user=None):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(user or self.user)
        response = client.get(reverse("csrf"))
        return client, response.cookies["csrftoken"].value

    def bulk(self, client, token, items, parent_id=None, goal=None):
        return client.post(
            reverse("goal-subtask-bulk", args=[(goal or self.goal).pk]),
            {"parent_id": parent_id, "items": items},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

    def sql_items(self):
        return [{"title": "Модуль 1", "children": [
            {"title": "Урок 9", "children": [{"title": "Задание 1"}, {"title": "Задание 2"}]},
            {"title": "Урок 10"},
        ]}]

    def test_bulk_nested_creation_positions_and_counters(self):
        client, token = self.csrf_client()
        response = self.bulk(client, token, self.sql_items())
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["created_count"], 5)
        nodes = {node.title: node for node in self.goal.subtasks.all()}
        self.assertTrue(nodes["Модуль 1"].is_group)
        self.assertTrue(nodes["Урок 9"].is_group)
        self.assertFalse(nodes["Задание 1"].is_group)
        self.assertEqual(nodes["Урок 9"].parent_id, nodes["Модуль 1"].pk)
        self.assertEqual(nodes["Задание 1"].parent_id, nodes["Урок 9"].pk)
        self.assertEqual(nodes["Задание 1"].position, 1)
        self.assertEqual(nodes["Задание 2"].position, 2)
        self.assertEqual(nodes["Урок 10"].position, 2)
        goal_data = response.data["goal"]
        self.assertEqual(goal_data["total_count"], 3)
        self.assertEqual(goal_data["completed_count"], 0)
        by_id = {item["id"]: item for item in goal_data["subtasks"]}
        module = by_id[nodes["Модуль 1"].pk]
        self.assertEqual((module["completed_count"], module["total_count"], module["progress"]), (0, 3, 0))
        lesson = by_id[nodes["Урок 9"].pk]
        self.assertEqual((lesson["completed_count"], lesson["total_count"]), (0, 2))

    def test_group_cannot_be_completed_or_planned(self):
        client, token = self.csrf_client()
        created = client.post(
            reverse("goal-subtask-create", args=[self.goal.pk]),
            {"title": "Модуль 1", "is_group": True},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        group_id = next(item["id"] for item in created.data["goal"]["subtasks"] if item["is_group"])
        completed = client.post(reverse("goal-subtask-complete", args=[group_id]), {}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(completed.status_code, status.HTTP_400_BAD_REQUEST)
        planned = client.post(
            reverse("goal-task-plan"),
            {"subtask_id": group_id, "date": self.selected_date},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(planned.status_code, status.HTTP_404_NOT_FOUND)

    def test_leaf_completion_updates_ancestors_and_archives_only_when_all_leaves_done(self):
        client, token = self.csrf_client()
        self.bulk(client, token, [{"title": "Модуль 1", "children": [{"title": "Задание 1"}, {"title": "Задание 2"}]}])
        nodes = {node.title: node for node in self.goal.subtasks.all()}
        first = client.post(reverse("goal-subtask-complete", args=[nodes["Задание 1"].pk]), {}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(first.data["celebration"], "task")
        self.assertFalse(first.data["goal"]["is_archived"])
        self.assertEqual(first.data["goal"]["progress"], 50)
        module = next(item for item in first.data["goal"]["subtasks"] if item["is_group"])
        self.assertEqual((module["completed_count"], module["total_count"], module["progress"]), (1, 2, 50))
        second = client.post(reverse("goal-subtask-complete", args=[nodes["Задание 2"].pk]), {}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(second.data["celebration"], "goal")
        self.assertTrue(second.data["goal"]["is_archived"])
        self.assertEqual(second.data["goal"]["progress"], 100)

    def test_group_delete_cascades_day_tasks_and_auto_archives(self):
        client, token = self.csrf_client()
        self.bulk(client, token, [{"title": "Модуль 1", "children": [{"title": "Задание 1"}]}])
        nodes = {node.title: node for node in self.goal.subtasks.all()}
        leaf = nodes["Задание 1"]
        for day in (date(2026, 12, 11), date(2026, 12, 12)):
            Task.objects.create(owner=self.user, goal_subtask=leaf, title=leaf.title, date=day)
        done = GoalSubtask.objects.create(goal=self.goal, title="Финал", is_completed=True)
        deleted = client.delete(reverse("goal-subtask-detail", args=[nodes["Модуль 1"].pk]), HTTP_X_CSRFTOKEN=token)
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Task.objects.filter(goal_subtask=leaf).exists())
        self.assertFalse(GoalSubtask.objects.filter(pk=leaf.pk).exists())
        self.assertTrue(GoalSubtask.objects.filter(pk=done.pk).exists())
        self.goal.refresh_from_db()
        self.assertTrue(self.goal.is_archived)

    def test_available_excludes_groups_and_returns_path(self):
        client, token = self.csrf_client()
        self.bulk(client, token, self.sql_items())
        response = client.get(f'{reverse("goal-subtask-available")}?date={self.selected_date}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        titles = {item["title"] for item in response.data}
        self.assertEqual(titles, {"Задание 1", "Задание 2", "Урок 10"})
        task_one = next(item for item in response.data if item["title"] == "Задание 1")
        self.assertEqual(task_one["path"], ["Модуль 1", "Урок 9"])
        lesson_ten = next(item for item in response.data if item["title"] == "Урок 10")
        self.assertEqual(lesson_ten["path"], ["Модуль 1"])

    def test_bulk_reactivates_only_when_leaf_created(self):
        client, token = self.csrf_client()
        self.goal.is_archived = True
        self.goal.save(update_fields=["is_archived", "updated_at"])
        group_only = self.bulk(client, token, [{"title": "Пустая группа", "children": []}])
        self.assertFalse(group_only.data["reactivated"])
        self.assertTrue(group_only.data["goal"]["is_archived"])
        with_leaf = self.bulk(client, token, [{"title": "Задание"}])
        self.assertTrue(with_leaf.data["reactivated"])
        self.assertFalse(with_leaf.data["goal"]["is_archived"])

    def test_groups_only_goal_can_be_completed_via_button(self):
        client, token = self.csrf_client()
        self.bulk(client, token, [{"title": "Модуль 1", "children": []}])
        response = client.post(reverse("goal-complete", args=[self.goal.pk]), {}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["celebration"], "goal")

    def test_bulk_validation_limits(self):
        client, token = self.csrf_client()
        self.assertEqual(self.bulk(client, token, []).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.bulk(client, token, [{"title": "   "}]).status_code, status.HTTP_400_BAD_REQUEST)
        too_many = [{"title": f"Задание {index}"} for index in range(501)]
        self.assertEqual(self.bulk(client, token, too_many).status_code, status.HTTP_400_BAD_REQUEST)
        deep = {"title": "Уровень"}
        for _ in range(21):
            deep = {"title": "Уровень", "children": [deep]}
        self.assertEqual(self.bulk(client, token, [deep]).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(self.goal.subtasks.exists())

    def test_parent_validation_and_isolation(self):
        client, token = self.csrf_client()
        foreign_goal = Goal.objects.create(owner=self.other, title="Чужая цель")
        foreign_group = GoalSubtask.objects.create(goal=foreign_goal, title="Чужая группа", is_group=True)
        leaf = GoalSubtask.objects.create(goal=self.goal, title="Лист")
        for parent_id in (foreign_group.pk, leaf.pk, 999999):
            response = client.post(
                reverse("goal-subtask-create", args=[self.goal.pk]),
                {"title": "Внутрь", "parent_id": parent_id},
                format="json",
                HTTP_X_CSRFTOKEN=token,
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, parent_id)
        foreign_bulk = self.bulk(client, token, [{"title": "Взлом"}], goal=foreign_goal)
        self.assertEqual(foreign_bulk.status_code, status.HTTP_404_NOT_FOUND)

    def test_statistics_count_leaves_only(self):
        client, token = self.csrf_client()
        self.bulk(client, token, self.sql_items())
        response = client.get(f'{reverse("statistics-overview")}?start=2026-12-01&end=2026-12-11')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        goal_row = next(item for item in response.data["goals"]["active"] if item["id"] == self.goal.pk)
        self.assertEqual(goal_row["total_count"], 3)
        self.assertEqual(goal_row["completed_count"], 0)
