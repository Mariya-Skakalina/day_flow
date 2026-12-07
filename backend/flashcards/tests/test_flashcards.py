from io import BytesIO
from unittest.mock import patch as mock_patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from flashcards.models import LanguageCard, LanguageFolder, TrainingAnswer, TrainingSession


class FlashcardApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.user)
        self.csrf = self.client.get(reverse("csrf")).cookies["csrftoken"].value

    def post(self, url, data=None, *, format="json"):
        return self.client.post(url, data or {}, format=format, HTTP_X_CSRFTOKEN=self.csrf)

    def patch(self, url, data):
        return self.client.patch(url, data, format="json", HTTP_X_CSRFTOKEN=self.csrf)

    def delete(self, url):
        return self.client.delete(url, HTTP_X_CSRFTOKEN=self.csrf)

    def folder(self, name="Английский"):
        response = self.post(reverse("flashcard-folder-list"), {"name": name})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return response.data

    def card(self, folder, term="umbrella", translation="зонт", **extra):
        response = self.post(reverse("flashcard-card-list"), {"folder": folder["id"], "term": term, "translation": translation, **extra})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return response.data

    def test_folders_crud_counts_and_unicode_cards(self):
        english = self.folder()
        chinese = self.folder("中文")
        korean = self.folder("한국어")
        self.card(english)
        review = self.card(chinese, "雨伞", "зонт", status="review")
        self.card(korean, "우산", "зонт", status="archived")
        folders = self.client.get(reverse("flashcard-folder-list"))
        by_name = {entry["name"]: entry for entry in folders.data}
        self.assertEqual(by_name["Английский"]["learning_count"], 1)
        self.assertEqual(by_name["中文"]["review_count"], 1)
        self.assertEqual(by_name["한국어"]["archived_count"], 1)
        detail = reverse("flashcard-folder-detail", args=[english["id"]])
        self.assertEqual(self.patch(detail, {"name": "English"}).data["name"], "English")
        self.assertEqual(review["term"], "雨伞")

    def test_card_defaults_search_edit_and_hard_delete(self):
        folder = self.folder()
        card = self.card(folder, alternative_translations=["зонтик"], alternative_terms=["Umbrella"])
        self.assertEqual(card["status"], "learning")
        search = self.client.get(reverse("flashcard-card-list"), {"folder": folder["id"], "q": "ЗОНТ"})
        self.assertEqual([entry["id"] for entry in search.data], [card["id"]])
        detail = reverse("flashcard-card-detail", args=[card["id"]])
        updated = self.patch(detail, {"pronunciation": "ʌmˈbrelə", "status": "review"})
        self.assertEqual(updated.data["status"], "review")
        self.assertEqual(self.delete(detail).status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(LanguageCard.objects.filter(pk=card["id"]).exists())

    def test_image_upload_validation(self):
        card = self.card(self.folder())
        output = BytesIO()
        Image.new("RGB", (40, 40), "#dfe3cd").save(output, "PNG")
        image = SimpleUploadedFile("word.png", output.getvalue(), content_type="image/png")
        uploaded = self.post(reverse("flashcard-card-image", args=[card["id"]]), {"image": image}, format="multipart")
        self.assertEqual(uploaded.status_code, status.HTTP_200_OK, uploaded.data)
        invalid = SimpleUploadedFile("word.svg", b"<svg/>", content_type="image/svg+xml")
        self.assertEqual(self.post(reverse("flashcard-card-image", args=[card["id"]]), {"image": invalid}, format="multipart").status_code, status.HTTP_400_BAD_REQUEST)

    @mock_patch("flashcards.views.random.shuffle", lambda cards: None)
    def test_training_both_directions_alternatives_unicode_and_no_duplicates(self):
        folder = self.folder()
        first = self.card(folder, status="review", alternative_terms=["parapluié"], alternative_translations=["зонтик"])
        second = self.card(folder, "고양이", "кошка", status="review")
        start = self.post(reverse("flashcard-training-start"), {"folder": folder["id"], "source_status": "review", "mode": "to_target", "count": "all", "card_ids": [first["id"]]})
        self.assertEqual(start.status_code, status.HTTP_201_CREATED, start.data)
        session_id = start.data["session"]["id"]
        self.assertEqual(start.data["task"]["card_id"], first["id"])
        accepted = self.post(reverse("flashcard-training-answer", args=[session_id]), {"answer": "  PARAPLUIÉ  "})
        self.assertTrue(accepted.data["result"]["is_correct"])
        self.assertTrue(accepted.data["completed"])

        all_cards = self.post(reverse("flashcard-training-start"), {"folder": folder["id"], "source_status": "review", "mode": "to_target", "count": "all"})
        session = TrainingSession.objects.get(pk=all_cards.data["session"]["id"])
        self.assertEqual(len(session.card_order), len(set(session.card_order)))
        self.assertEqual(len(session.card_order), 2)

        reverse_start = self.post(reverse("flashcard-training-start"), {"folder": folder["id"], "source_status": "review", "mode": "to_russian", "count": 10, "card_ids": [first["id"]]})
        answer = self.post(reverse("flashcard-training-answer", args=[reverse_start.data["session"]["id"]]), {"answer": "зонтик"})
        self.assertTrue(answer.data["result"]["is_correct"])

    def test_image_and_mixed_training_eligibility(self):
        folder = self.folder()
        with_image = LanguageCard.objects.create(folder_id=folder["id"], term="apple", translation="яблоко", status="review", image="flashcards/test/apple.png")
        self.card(folder, "pear", "груша", status="review")
        image_session = self.post(reverse("flashcard-training-start"), {"folder": folder["id"], "source_status": "review", "mode": "image", "count": "all"})
        self.assertEqual(image_session.data["session"]["total"], 1)
        self.assertEqual(image_session.data["task"]["card_id"], with_image.id)
        mixed = self.post(reverse("flashcard-training-start"), {"folder": folder["id"], "source_status": "review", "mode": "mixed", "count": "all"})
        self.assertEqual(mixed.data["session"]["total"], 2)

    def test_archive_is_separate_status_and_errors_do_not_move_cards(self):
        folder = self.folder()
        review = self.card(folder, status="review")
        archived = self.card(folder, "book", "книга", status="archived")
        regular = self.client.get(reverse("flashcard-card-list"), {"folder": folder["id"], "status": "review"})
        self.assertEqual([entry["id"] for entry in regular.data], [review["id"]])
        start = self.post(reverse("flashcard-training-start"), {"folder": folder["id"], "source_status": "archived", "mode": "to_russian", "count": "all"})
        self.assertEqual(start.data["task"]["card_id"], archived["id"])
        self.post(reverse("flashcard-training-answer", args=[start.data["session"]["id"]]), {"answer": "неверно"})
        self.assertEqual(LanguageCard.objects.get(pk=archived["id"]).status, "archived")

    def test_retry_errors_only_when_cards_remain_in_source_status(self):
        folder = self.folder()
        first = self.card(folder, status="review")
        second = self.card(folder, "book", "книга", status="review")
        retry = self.post(reverse("flashcard-training-start"), {"folder": folder["id"], "source_status": "review", "mode": "to_target", "count": "all", "card_ids": [first["id"], second["id"]]})
        self.assertEqual(retry.data["session"]["total"], 2)
        self.patch(reverse("flashcard-card-detail", args=[first["id"]]), {"status": "learning"})
        another = self.post(reverse("flashcard-training-start"), {"folder": folder["id"], "source_status": "review", "mode": "to_target", "count": "all", "card_ids": [first["id"], second["id"]]})
        self.assertEqual(another.data["session"]["total"], 1)

    def test_owner_isolation_auth_and_csrf(self):
        foreign_folder = LanguageFolder.objects.create(owner=self.other, name="Чужая")
        foreign = LanguageCard.objects.create(folder=foreign_folder, term="secret", translation="секрет")
        self.assertEqual(self.client.get(reverse("flashcard-folder-detail", args=[foreign_folder.id])).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get(reverse("flashcard-card-detail", args=[foreign.id])).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.post(reverse("flashcard-folder-list"), {"name": "Без CSRF"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(APIClient().get(reverse("flashcard-folder-list")).status_code, status.HTTP_403_FORBIDDEN)
