from django.db.models.signals import post_delete
from django.dispatch import receiver

from .models import NoteImage


@receiver(post_delete, sender=NoteImage)
def delete_note_image_file(sender, instance, **kwargs):
    if instance.image:
        instance.image.delete(save=False)
