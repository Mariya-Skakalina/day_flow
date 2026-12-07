from datetime import datetime, time, timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from goals.models import Goal, GoalCompletionEvent, GoalSubtask
from goals.services import add_subtask, complete_empty_goal, complete_subtask
from habits.models import Habit, HabitCompletion
from planner.models import RecurrenceSchedule, Task


class StatisticsApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)
        self.client = APIClient()
        self.client.force_login(self.user)
        self.today = timezone.localdate()

    def at_noon(self, value):
        return timezone.make_aware(datetime.combine(value, time(hour=12)), timezone.get_current_timezone())

    def url(self, start=None, end=None):
        start = start or self.today - timedelta(days=6)
        end = end or self.today
        return f'{reverse("statistics-overview")}?start={start}&end={end}'

    def test_rejects_missing_reversed_and_excessive_periods(self):
        self.assertEqual(self.client.get(reverse("statistics-overview")).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.get(self.url(self.today, self.today - timedelta(days=1))).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.get(self.url(self.today - timedelta(days=3660), self.today)).status_code, status.HTTP_400_BAD_REQUEST)

    def test_counts_planned_occurrences_but_actual_goal_subtask_once(self):
        goal = Goal.objects.create(owner=self.user, title="Большая цель")
        subtask = GoalSubtask.objects.create(goal=goal, title="Один общий шаг")
        dates = [self.today - timedelta(days=2), self.today - timedelta(days=1), self.today]
        for value in dates:
            Task.objects.create(owner=self.user, title=subtask.title, date=value, goal_subtask=subtask)
        complete_subtask(subtask_id=subtask.pk, owner=self.user)

        ordinary = Task.objects.create(owner=self.user, title="Обычная задача", date=self.today, is_completed=True, completed_at=self.at_noon(self.today))
        foreign = Task.objects.create(owner=self.other, title="Чужая", date=self.today, is_completed=True, completed_at=self.at_noon(self.today))
        response = self.client.get(self.url(dates[0], dates[-1]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["summary"]["planned_total"], 4)
        self.assertEqual(response.data["summary"]["planned_completed"], 4)
        self.assertEqual(response.data["summary"]["plan_progress"], 100)
        self.assertEqual(response.data["summary"]["completed_tasks"], 2)
        self.assertEqual(response.data["summary"]["completed_goals"], 1)
        chart_items = [item for bucket in response.data["activity"]["buckets"] for item in bucket["items"]]
        actual_ids = {item["id"] for item in chart_items}
        self.assertIn(ordinary.pk, actual_ids)
        self.assertNotIn(foreign.pk, actual_ids)
        self.assertNotIn(subtask.pk, actual_ids)
        self.assertTrue(all(item["kind"] == "task" for item in chart_items))
        self.assertEqual(response.data["activity"]["buckets"][-1]["cumulative"], 1)

    def test_recurring_instances_are_materialized_and_completed_independently(self):
        start = self.today - timedelta(days=2)
        schedule = RecurrenceSchedule.objects.create(owner=self.user, title="Повтор", frequency="daily", start_date=start)
        Task.objects.create(owner=self.user, title="Повтор", date=start, recurrence=schedule, is_completed=True, completed_at=self.at_noon(start))
        response = self.client.get(self.url(start, self.today))
        self.assertEqual(response.data["summary"]["planned_total"], 3)
        self.assertEqual(response.data["summary"]["planned_completed"], 1)
        self.assertEqual(response.data["summary"]["completed_tasks"], 1)
        buckets = response.data["activity"]["buckets"]
        self.assertEqual([bucket["count"] for bucket in buckets], [1, 0, 0])
        self.assertEqual([bucket["cumulative"] for bucket in buckets], [1, 1, 1])

    def test_backdated_task_is_grouped_by_actual_completion_date(self):
        planned_date = self.today - timedelta(days=4)
        completion_date = self.today - timedelta(days=1)
        task = Task.objects.create(
            owner=self.user,
            title="Закрыта позже",
            date=planned_date,
            is_completed=True,
            completed_at=self.at_noon(completion_date),
        )
        response = self.client.get(self.url(planned_date, self.today))
        buckets = {bucket["start"]: bucket for bucket in response.data["activity"]["buckets"]}
        self.assertEqual(buckets[planned_date.isoformat()]["count"], 0)
        self.assertEqual(buckets[completion_date.isoformat()]["count"], 1)
        self.assertEqual(buckets[completion_date.isoformat()]["items"][0]["id"], task.pk)
        self.assertEqual(response.data["activity"]["buckets"][-1]["cumulative"], 1)

    def test_empty_period_returns_neutral_values_and_zero_days(self):
        response = self.client.get(self.url())
        self.assertIsNone(response.data["summary"]["plan_progress"])
        self.assertEqual(response.data["summary"]["completed_tasks"], 0)
        self.assertTrue(all(day["progress"] is None for day in response.data["calendar"]))
        self.assertTrue(all(bucket["count"] == 0 for bucket in response.data["activity"]["buckets"]))

    def test_habits_ignore_days_before_creation_and_future_dates(self):
        start = self.today - timedelta(days=4)
        habit = Habit.objects.create(owner=self.user, title="Вода")
        created = self.at_noon(self.today - timedelta(days=2))
        Habit.objects.filter(pk=habit.pk).update(created_at=created)
        HabitCompletion.objects.create(habit=habit, date=self.today - timedelta(days=1))
        response = self.client.get(self.url(start, self.today + timedelta(days=2)))
        item = response.data["habits"][0]
        self.assertEqual(item["applicable_days"], 3)
        self.assertEqual(item["completed_days"], 1)
        self.assertEqual(item["progress"], 33)
        self.assertEqual(item["days"][0]["date"], (self.today - timedelta(days=2)).isoformat())

    def test_reopened_goal_keeps_each_completion_event(self):
        goal = Goal.objects.create(owner=self.user, title="Повторно завершить")
        complete_empty_goal(goal_id=goal.pk, owner=self.user)
        add_subtask(goal_id=goal.pk, owner=self.user, title="Новый шаг")
        subtask = goal.subtasks.get()
        complete_subtask(subtask_id=subtask.pk, owner=self.user)
        response = self.client.get(self.url(self.today, self.today))
        self.assertEqual(response.data["summary"]["completed_goals"], 2)
        self.assertEqual(len(response.data["goals"]["completed"]), 2)
        self.assertEqual(GoalCompletionEvent.objects.filter(goal=goal).count(), 2)

    def test_requires_approved_user(self):
        anonymous = APIClient()
        self.assertEqual(anonymous.get(self.url()).status_code, status.HTTP_403_FORBIDDEN)
        pending = User.objects.create_user("pending", "pending@example.com", "password")
        anonymous.force_login(pending)
        self.assertEqual(anonymous.get(self.url()).status_code, status.HTTP_403_FORBIDDEN)
