from decimal import Decimal

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from shopping.models import ShoppingItem


class ShoppingItemApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)

    def csrf_client(self, user=None):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(user or self.user)
        response = client.get(reverse("csrf"))
        return client, response.cookies["csrftoken"].value

    def create(self, client, token, **overrides):
        payload = {"name": "Молоко", **overrides}
        return client.post(reverse("shopping-item-list"), payload, format="json", HTTP_X_CSRFTOKEN=token)

    def patch(self, client, token, pk, payload):
        return client.patch(reverse("shopping-item-detail", args=[pk]), payload, format="json", HTTP_X_CSRFTOKEN=token)

    def test_create_with_defaults_and_trimming(self):
        client, token = self.csrf_client()
        created = self.create(client, token, name="  Молоко  ")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["name"], "Молоко")
        self.assertEqual(Decimal(created.data["quantity"]), Decimal("1"))
        self.assertIsInstance(created.data["quantity"], str)
        self.assertEqual(created.data["unit"], "шт.")
        self.assertEqual(created.data["comment"], "")
        self.assertFalse(created.data["purchased"])
        self.assertIsNone(created.data["purchased_at"])
        item = ShoppingItem.objects.get(pk=created.data["id"])
        self.assertEqual(item.owner, self.user)

    def test_item_crud_and_purchase_toggle(self):
        client, token = self.csrf_client()
        created = self.create(client, token, quantity="0.5", unit="кг", comment="  безлактозное  ")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["comment"], "безлактозное")
        pk = created.data["id"]

        updated = self.patch(client, token, pk, {"name": "Кефир", "quantity": "2", "unit": "л", "comment": ""})
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["name"], "Кефир")
        self.assertEqual(Decimal(updated.data["quantity"]), Decimal("2"))
        self.assertEqual(updated.data["unit"], "л")

        purchased = self.patch(client, token, pk, {"purchased": True})
        self.assertEqual(purchased.status_code, status.HTTP_200_OK)
        self.assertTrue(purchased.data["purchased"])
        self.assertIsNotNone(purchased.data["purchased_at"])

        returned = self.patch(client, token, pk, {"purchased": False})
        self.assertEqual(returned.status_code, status.HTTP_200_OK)
        self.assertFalse(returned.data["purchased"])
        self.assertIsNone(returned.data["purchased_at"])

        listed = client.get(reverse("shopping-item-list"))
        self.assertEqual([item["id"] for item in listed.data], [pk])

        deleted = client.delete(reverse("shopping-item-delete", args=[pk]), HTTP_X_CSRFTOKEN=token)
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ShoppingItem.objects.filter(pk=pk).exists())

    def test_purchased_at_is_read_only(self):
        client, token = self.csrf_client()
        created = self.create(client, token, purchased_at="2020-01-01T00:00:00Z")
        self.assertIsNone(created.data["purchased_at"])
        patched = self.patch(client, token, created.data["id"], {"purchased_at": "2020-01-01T00:00:00Z"})
        self.assertIsNone(patched.data["purchased_at"])

    def test_duplicate_unpurchased_name_rejected(self):
        client, token = self.csrf_client()
        self.assertEqual(self.create(client, token).status_code, status.HTTP_201_CREATED)
        duplicate = self.create(client, token, name="  МОЛОКО ")
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("уже в списке покупок", duplicate.data["name"][0])
        self.assertEqual(ShoppingItem.objects.filter(owner=self.user).count(), 1)

    def test_same_name_allowed_when_existing_is_purchased(self):
        client, token = self.csrf_client()
        first = self.create(client, token)
        self.patch(client, token, first.data["id"], {"purchased": True})
        second = self.create(client, token, name="молоко")
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)

    def test_unpurchase_with_name_conflict_rejected(self):
        client, token = self.csrf_client()
        bought = self.create(client, token)
        self.patch(client, token, bought.data["id"], {"purchased": True})
        self.create(client, token, name="молоко")
        conflict = self.patch(client, token, bought.data["id"], {"purchased": False})
        self.assertEqual(conflict.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("уже в списке покупок", conflict.data["name"][0])

    def test_rename_conflict_rejected_and_self_rename_allowed(self):
        client, token = self.csrf_client()
        self.create(client, token)
        second = self.create(client, token, name="Хлеб")
        conflict = self.patch(client, token, second.data["id"], {"name": "МОЛОКО"})
        self.assertEqual(conflict.status_code, status.HTTP_400_BAD_REQUEST)
        same = self.patch(client, token, second.data["id"], {"name": "Хлеб", "quantity": "2"})
        self.assertEqual(same.status_code, status.HTTP_200_OK)

    def test_validation_errors(self):
        client, token = self.csrf_client()
        for payload in (
            {"name": "   "},
            {"name": "Соль", "quantity": "0"},
            {"name": "Соль", "quantity": "-1"},
            {"name": "Соль", "quantity": "abc"},
            {"name": "Соль", "unit": "тонна"},
        ):
            response = client.post(reverse("shopping-item-list"), payload, format="json", HTTP_X_CSRFTOKEN=token)
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, payload)
        self.assertFalse(ShoppingItem.objects.exists())

    def test_clear_purchased_deletes_only_own_purchased(self):
        mine_bought = ShoppingItem.objects.create(owner=self.user, name="Сыр", purchased=True)
        mine_pending = ShoppingItem.objects.create(owner=self.user, name="Хлеб")
        foreign_bought = ShoppingItem.objects.create(owner=self.other, name="Чужой сыр", purchased=True)
        client, token = self.csrf_client()
        response = client.post(reverse("shopping-clear-purchased"), {}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["deleted"], 1)
        self.assertFalse(ShoppingItem.objects.filter(pk=mine_bought.pk).exists())
        self.assertTrue(ShoppingItem.objects.filter(pk=mine_pending.pk).exists())
        self.assertTrue(ShoppingItem.objects.filter(pk=foreign_bought.pk).exists())

    def test_items_are_isolated_by_owner(self):
        foreign = ShoppingItem.objects.create(owner=self.other, name="Чужой товар", purchased=True)
        client, token = self.csrf_client()
        self.assertEqual(client.get(reverse("shopping-item-list")).data, [])
        detail = reverse("shopping-item-detail", args=[foreign.pk])
        self.assertEqual(client.get(detail).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.patch(client, token, foreign.pk, {"name": "Взлом"}).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(client.delete(reverse("shopping-item-delete", args=[foreign.pk]), HTTP_X_CSRFTOKEN=token).status_code, status.HTTP_404_NOT_FOUND)
        cleared = client.post(reverse("shopping-clear-purchased"), {}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(cleared.data["deleted"], 0)
        self.assertTrue(ShoppingItem.objects.filter(pk=foreign.pk).exists())

    def test_api_requires_approved_session_and_csrf(self):
        self.assertEqual(self.client.get(reverse("shopping-item-list")).status_code, status.HTTP_403_FORBIDDEN)
        pending = User.objects.create_user("pending", "pending@example.com", "password")
        pending_client, pending_token = self.csrf_client(pending)
        denied = self.create(pending_client, pending_token)
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        client, _ = self.csrf_client()
        missing_csrf = client.post(reverse("shopping-item-list"), {"name": "Нет"}, format="json")
        self.assertEqual(missing_csrf.status_code, status.HTTP_403_FORBIDDEN)
