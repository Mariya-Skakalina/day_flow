from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from leisure.models import LeisureItem, LeisureTag


class LeisureApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.user)
        self.token = self.client.get(reverse("csrf")).cookies["csrftoken"].value

    def post(self, url, data=None, *, format="json"):
        return self.client.post(url, data or {}, format=format, HTTP_X_CSRFTOKEN=self.token)

    def patch(self, url, data, *, format="json"):
        return self.client.patch(url, data, format=format, HTTP_X_CSRFTOKEN=self.token)

    def delete(self, url):
        return self.client.delete(url, HTTP_X_CSRFTOKEN=self.token)

    def create_item(self, title="История", **overrides):
        response = self.post(reverse("leisure-item-list"), {"title": title, **overrides})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return response

    def image_file(self, name="cover.png"):
        output = BytesIO()
        Image.new("RGB", (32, 48), "#dfe3cd").save(output, format="PNG")
        return SimpleUploadedFile(name, output.getvalue(), content_type="image/png")

    def test_create_with_title_only_edit_and_delete(self):
        created = self.create_item("  Моя дорама  ")
        self.assertEqual(created.data["title"], "Моя дорама")
        self.assertEqual(created.data["status"], LeisureItem.Status.UNWATCHED)
        self.assertFalse(created.data["is_favorite"])

        detail = reverse("leisure-item-detail", args=[created.data["id"]])
        updated = self.patch(detail, {"country": "Корея", "format": "drama", "rating": 9})
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["rating"], 9)
        self.assertEqual(self.delete(detail).status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(LeisureItem.objects.filter(pk=created.data["id"]).exists())

    def test_cover_upload_and_validation(self):
        item = self.create_item().data
        cover_url = reverse("leisure-cover", args=[item["id"]])
        uploaded = self.post(cover_url, {"cover": self.image_file()}, format="multipart")
        self.assertEqual(uploaded.status_code, status.HTTP_200_OK, uploaded.data)
        self.assertTrue(uploaded.data["cover_url"].endswith(".png"))

        invalid = SimpleUploadedFile("cover.svg", b"<svg/>", content_type="image/svg+xml")
        rejected = self.post(cover_url, {"cover": invalid}, format="multipart")
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)

    def test_alternative_names_search_and_combined_filters(self):
        first = self.create_item(
            "Основное",
            alternative_names=["Тайное имя"],
            description="История о вирусе",
            format="drama",
            country="Корея",
            status="planned",
            rating=8,
            is_favorite=True,
            tags=["Вирусы", "Умная героиня"],
        ).data
        self.create_item("Другое", format="movie", country="США", status="watched", rating=10, tags=["Вирусы"])
        response = self.client.get(reverse("leisure-item-list"), {
            "q": "тайное", "format": "drama", "country": "Корея",
            "status": "planned", "rating_min": 8, "favorite": "true",
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual([item["id"] for item in response.data], [first["id"]])

    def test_tags_are_reused_deduplicated_and_support_and_or(self):
        first = self.create_item("Первая", tags=[" Месть ", "месть", "Развод"]).data
        second = self.create_item("Вторая", tags=["МЕСТЬ"]).data
        self.assertEqual(LeisureTag.objects.filter(owner=self.user).count(), 2)
        self.assertEqual(len(first["tags"]), 2)
        self.assertEqual(second["tags"], ["Месть"])

        base = reverse("leisure-item-list")
        and_response = self.client.get(f"{base}?tag=Месть&tag=Развод&tag_mode=and")
        or_response = self.client.get(f"{base}?tag=Развод&tag=Несуществующий&tag_mode=or")
        self.assertEqual([item["title"] for item in and_response.data], ["Первая"])
        self.assertEqual([item["title"] for item in or_response.data], ["Первая"])

    def test_tags_can_be_renamed_and_deleted(self):
        self.create_item(tags=["Старый тег"])
        tag = LeisureTag.objects.get(owner=self.user)
        renamed = self.patch(reverse("leisure-tag-detail", args=[tag.pk]), {"name": "Новый тег"})
        self.assertEqual(renamed.status_code, status.HTTP_200_OK)
        self.assertEqual(renamed.data["name"], "Новый тег")
        self.assertEqual(self.delete(reverse("leisure-tag-detail", args=[tag.pk])).status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(LeisureTag.objects.filter(pk=tag.pk).exists())

    def test_favorite_is_independent_from_status(self):
        item = self.create_item(status="awaiting", is_favorite=True).data
        self.assertEqual(item["status"], "awaiting")
        self.assertTrue(item["is_favorite"])
        updated = self.patch(reverse("leisure-item-detail", args=[item["id"]]), {"is_favorite": False})
        self.assertEqual(updated.data["status"], "awaiting")
        self.assertFalse(updated.data["is_favorite"])

    def test_recommendations_prioritize_status_then_overlap_and_refresh(self):
        source = self.create_item("Источник", tags=["Месть", "Развод", "Поезда"]).data
        planned = self.create_item("В планах", status="planned", tags=["Месть"]).data
        unwatched = self.create_item("Не просмотрено", tags=["Месть", "Развод"]).data
        watching = self.create_item("Смотрю", status="watching", tags=["Месть", "Развод", "Поезда"]).data
        watched = self.create_item("Просмотрено", status="watched", tags=["Месть", "Развод", "Поезда"]).data
        self.create_item("Брошено", status="dropped", tags=["Месть", "Развод", "Поезда"])
        self.create_item("Без совпадений", tags=["Зомби"])

        url = reverse("leisure-recommendations", args=[source["id"]])
        response = self.client.get(url)
        self.assertEqual([item["id"] for item in response.data], [unwatched["id"], planned["id"], watching["id"], watched["id"]])
        self.assertTrue(all(item["id"] != source["id"] for item in response.data))
        self.assertEqual(response.data[0]["matching_count"], 2)
        self.assertCountEqual(response.data[0]["common_tags"], ["Месть", "Развод"])

        hidden = self.client.get(f"{url}?hide_watched=true")
        self.assertNotIn(watched["id"], [item["id"] for item in hidden.data])
        self.patch(reverse("leisure-item-detail", args=[planned["id"]]), {"tags": ["Зомби"]})
        refreshed = self.client.get(url)
        self.assertNotIn(planned["id"], [item["id"] for item in refreshed.data])

    def test_data_is_isolated_and_api_requires_approved_user_and_csrf(self):
        foreign = LeisureItem.objects.create(owner=self.other, title="Чужое")
        self.assertEqual(self.client.get(reverse("leisure-item-detail", args=[foreign.pk])).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get(reverse("leisure-item-list")).data, [])
        missing_csrf = self.client.post(reverse("leisure-item-list"), {"title": "Нет"}, format="json")
        self.assertEqual(missing_csrf.status_code, status.HTTP_403_FORBIDDEN)
        anonymous = APIClient()
        self.assertEqual(anonymous.get(reverse("leisure-item-list")).status_code, status.HTTP_403_FORBIDDEN)
