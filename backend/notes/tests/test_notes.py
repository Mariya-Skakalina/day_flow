from io import BytesIO
from tempfile import TemporaryDirectory

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from notes.models import Note, NoteFolder, NoteTag


class NoteApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("owner", "owner@example.com", "password", status=User.Status.APPROVED)
        self.other = User.objects.create_user("other", "other@example.com", "password", status=User.Status.APPROVED)
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.user)
        self.token = self.client.get(reverse("csrf")).cookies["csrftoken"].value

    def post(self, url, data, format="json"):
        return self.client.post(url, data, format=format, HTTP_X_CSRFTOKEN=self.token)

    def patch(self, url, data):
        return self.client.patch(url, data, format="json", HTTP_X_CSRFTOKEN=self.token)

    def delete(self, url):
        return self.client.delete(url, HTTP_X_CSRFTOKEN=self.token)

    def create_note(self, **overrides):
        payload = {
            "title": "План поездки",
            "content": "<h2>Идеи</h2><p>Купить билеты</p>",
            "color": "lilac",
            "tags": ["Личное", "Планы"],
            **overrides,
        }
        return self.post(reverse("note-list"), payload)

    def test_create_edit_pin_and_optional_title(self):
        created = self.create_note(title="")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["title"], "")
        self.assertEqual(created.data["tags"], ["Личное", "Планы"])
        note = Note.objects.get(pk=created.data["id"])
        self.assertEqual(note.plain_text, "Идеи Купить билеты")

        updated = self.patch(reverse("note-detail", args=[note.pk]), {
            "title": "Поездка", "content": "<p><strong>Готово</strong></p>", "is_pinned": True,
        })
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertTrue(updated.data["is_pinned"])
        note.refresh_from_db()
        self.assertEqual(note.plain_text, "Готово")
        reloaded = self.client.get(reverse("note-detail", args=[note.pk]))
        self.assertEqual(reloaded.data["content"], "<p><strong>Готово</strong></p>")

    def test_sanitizes_xss_but_keeps_editor_formatting(self):
        created = self.create_note(content=(
            '<script>alert(1)</script><p><u>Текст</u> <a href="javascript:alert(1)">ссылка</a></p>'
            '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked></label><div><p>Готово</p></div></li></ul>'
            '<table><tbody><tr><td>Ячейка</td></tr></tbody></table>'
        ))
        self.assertNotIn("<script", created.data["content"])
        self.assertNotIn("javascript:", created.data["content"])
        self.assertIn("<u>Текст</u>", created.data["content"])
        self.assertIn("<div><p>Готово</p></div>", created.data["content"])
        self.assertIn('data-checked="true"', created.data["content"])
        self.assertIn("<table>", created.data["content"])

    def test_search_tag_filter_sort_and_pins_first(self):
        old = self.create_note(title="Список книг", content="<p>Фантастика</p>", tags=["Чтение"]).data
        pinned = self.create_note(title="Важная идея", content="<p>Проект DayFlow</p>", tags=["Работа"], is_pinned=True).data
        search = self.client.get(reverse("note-list"), {"q": "фантастика"})
        self.assertEqual([item["id"] for item in search.data], [old["id"]])
        filtered = self.client.get(reverse("note-list"), {"tag": "Работа", "sort": "created_asc"})
        self.assertEqual([item["id"] for item in filtered.data], [pinned["id"]])
        listed = self.client.get(reverse("note-list"), {"sort": "created_asc"})
        self.assertEqual(listed.data[0]["id"], pinned["id"])

    def test_archive_trash_restore_and_permanent_delete(self):
        note_id = self.create_note().data["id"]
        archived = self.patch(reverse("note-detail", args=[note_id]), {"state": "archived"})
        self.assertEqual(archived.data["state"], "archived")
        self.assertEqual(len(self.client.get(reverse("note-list"), {"state": "archived"}).data), 1)

        trashed = self.delete(reverse("note-delete", args=[note_id]))
        self.assertEqual(trashed.data["state"], "trashed")
        self.assertIsNotNone(trashed.data["deleted_at"])
        restored = self.patch(reverse("note-detail", args=[note_id]), {"state": "active"})
        self.assertEqual(restored.data["state"], "active")
        self.assertIsNone(restored.data["deleted_at"])

        self.delete(reverse("note-delete", args=[note_id]))
        removed = self.delete(f'{reverse("note-delete", args=[note_id])}?permanent=true')
        self.assertEqual(removed.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Note.objects.filter(pk=note_id).exists())

    def test_owner_isolation_csrf_and_tag_isolation(self):
        foreign = Note.objects.create(owner=self.other, title="Чужая", plain_text="Секрет")
        NoteTag.objects.create(owner=self.other, name="Скрытый")
        self.assertEqual(self.client.get(reverse("note-list")).data, [])
        self.assertEqual(self.client.get(reverse("note-detail", args=[foreign.pk])).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get(reverse("note-tags")).data, [])
        missing_csrf = self.client.post(reverse("note-list"), {"content": "нет"}, format="json")
        self.assertEqual(missing_csrf.status_code, status.HTTP_403_FORBIDDEN)

    def test_validated_image_upload(self):
        with TemporaryDirectory() as media_root, override_settings(MEDIA_ROOT=media_root):
            note_id = self.create_note().data["id"]
            buffer = BytesIO()
            Image.new("RGB", (2, 2), "white").save(buffer, format="PNG")
            upload = SimpleUploadedFile("image.png", buffer.getvalue(), content_type="image/png")
            response = self.post(reverse("note-image-upload", args=[note_id]), {"image": upload}, format="multipart")
            self.assertEqual(response.status_code, status.HTTP_201_CREATED)
            self.assertTrue(response.data["url"].startswith("/media/notes/"))

    def test_folder_and_subfolder_crud_depth_and_note_moving(self):
        root = self.post(reverse("note-folder-list"), {"name": "Английский"})
        self.assertEqual(root.status_code, status.HTTP_201_CREATED, root.data)
        child = self.post(reverse("note-folder-list"), {"name": "Грамматика", "parent": root.data["id"]})
        self.assertEqual(child.status_code, status.HTTP_201_CREATED, child.data)
        third = self.post(reverse("note-folder-list"), {"name": "Времена", "parent": child.data["id"]})
        self.assertEqual(third.status_code, status.HTTP_400_BAD_REQUEST)
        note = self.create_note(folder=child.data["id"])
        self.assertEqual(note.data["folder"], child.data["id"])
        moved = self.patch(reverse("note-detail", args=[note.data["id"]]), {"folder": root.data["id"]})
        self.assertEqual(moved.data["folder"], root.data["id"])
        renamed = self.patch(reverse("note-folder-detail", args=[child.data["id"]]), {"name": "Лексика"})
        self.assertEqual(renamed.data["name"], "Лексика")

    def test_folder_filter_unfiled_and_pinned_views(self):
        folder = self.post(reverse("note-folder-list"), {"name": "SQL"}).data
        filed = self.create_note(title="Оконные функции", folder=folder["id"], is_pinned=True).data
        unfiled = self.create_note(title="Без папки").data
        by_folder = self.client.get(reverse("note-list"), {"folder": folder["id"]})
        self.assertEqual([item["id"] for item in by_folder.data], [filed["id"]])
        no_folder = self.client.get(reverse("note-list"), {"folder": "unfiled"})
        self.assertEqual([item["id"] for item in no_folder.data], [unfiled["id"]])
        pinned = self.client.get(reverse("note-list"), {"pinned": "true"})
        self.assertEqual([item["id"] for item in pinned.data], [filed["id"]])

    def test_safe_folder_delete_requires_strategy_and_handles_children(self):
        root = self.post(reverse("note-folder-list"), {"name": "Python"}).data
        child = self.post(reverse("note-folder-list"), {"name": "Типы", "parent": root["id"]}).data
        first = self.create_note(title="Первая", folder=root["id"]).data
        second = self.create_note(title="Вторая", folder=child["id"]).data
        url = reverse("note-folder-delete", args=[root["id"]])
        self.assertEqual(self.delete(url).status_code, status.HTTP_400_BAD_REQUEST)
        response = self.client.delete(url, {"strategy": "unfiled"}, format="json", HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["moved_notes"], 2)
        self.assertFalse(NoteFolder.objects.filter(pk__in=[root["id"], child["id"]]).exists())
        self.assertEqual(Note.objects.filter(pk__in=[first["id"], second["id"]], folder__isnull=True).count(), 2)

    def test_safe_folder_delete_can_move_or_trash_notes(self):
        source = self.post(reverse("note-folder-list"), {"name": "Источник"}).data
        destination = self.post(reverse("note-folder-list"), {"name": "Назначение"}).data
        note_id = self.create_note(folder=source["id"]).data["id"]
        moved = self.client.delete(reverse("note-folder-delete", args=[source["id"]]), {"strategy": "move", "destination": destination["id"]}, format="json", HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(moved.status_code, status.HTTP_200_OK)
        self.assertEqual(Note.objects.get(pk=note_id).folder_id, destination["id"])

        trash_folder = self.post(reverse("note-folder-list"), {"name": "В корзину"}).data
        trash_note = self.create_note(folder=trash_folder["id"], is_pinned=True).data["id"]
        trashed = self.client.delete(reverse("note-folder-delete", args=[trash_folder["id"]]), {"strategy": "trash"}, format="json", HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(trashed.status_code, status.HTTP_200_OK)
        saved = Note.objects.get(pk=trash_note)
        self.assertEqual(saved.state, Note.State.TRASHED)
        self.assertIsNone(saved.folder_id)
        self.assertFalse(saved.is_pinned)

    def test_folder_isolation(self):
        foreign = NoteFolder.objects.create(owner=self.other, name="Чужая папка")
        self.assertEqual(self.client.get(reverse("note-folder-detail", args=[foreign.pk])).status_code, status.HTTP_404_NOT_FOUND)
        invalid = self.create_note(folder=foreign.pk)
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
