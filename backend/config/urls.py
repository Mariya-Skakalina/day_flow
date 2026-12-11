from django.contrib import admin
from django.conf import settings
from django.conf.urls.static import static
from django.urls import include, path

from .views import health


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health, name="health"),
    path("api/auth/", include("accounts.urls")),
    path("api/goals/", include("goals.urls")),
    path("api/planner/", include("planner.urls")),
    path("api/habits/", include("habits.urls")),
    path("api/notes/", include("notes.urls")),
    path("api/statistics/", include("analytics.urls")),
    path("api/leisure/", include("leisure.urls")),
    path("api/flashcards/", include("flashcards.urls")),
    path("api/shopping/", include("shopping.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
