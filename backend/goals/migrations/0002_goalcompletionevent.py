from django.db import migrations, models
import django.db.models.deletion


def copy_existing_completions(apps, schema_editor):
    Goal = apps.get_model("goals", "Goal")
    GoalCompletionEvent = apps.get_model("goals", "GoalCompletionEvent")
    GoalCompletionEvent.objects.bulk_create([
        GoalCompletionEvent(goal_id=goal.pk, completed_at=goal.completed_at)
        for goal in Goal.objects.filter(completed_at__isnull=False)
    ])


class Migration(migrations.Migration):
    dependencies = [("goals", "0001_initial")]

    operations = [
        migrations.CreateModel(
            name="GoalCompletionEvent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("completed_at", models.DateTimeField(db_index=True, verbose_name="завершено")),
                ("goal", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="completion_events", to="goals.goal", verbose_name="цель")),
            ],
            options={"verbose_name": "завершение цели", "verbose_name_plural": "завершения целей", "ordering": ["-completed_at", "-id"]},
        ),
        migrations.AddIndex(
            model_name="goalcompletionevent",
            index=models.Index(fields=["goal", "completed_at"], name="goals_completion_idx"),
        ),
        migrations.RunPython(copy_existing_completions, migrations.RunPython.noop),
    ]
