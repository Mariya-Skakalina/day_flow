from django.urls import path

from .views import (
    LeisureCoverView,
    LeisureItemDetailView,
    LeisureItemListCreateView,
    LeisureRecommendationView,
    LeisureTagDetailView,
    LeisureTagListCreateView,
)


urlpatterns = [
    path("items/", LeisureItemListCreateView.as_view(), name="leisure-item-list"),
    path("items/<int:pk>/", LeisureItemDetailView.as_view(), name="leisure-item-detail"),
    path("items/<int:pk>/cover/", LeisureCoverView.as_view(), name="leisure-cover"),
    path("items/<int:pk>/recommendations/", LeisureRecommendationView.as_view(), name="leisure-recommendations"),
    path("tags/", LeisureTagListCreateView.as_view(), name="leisure-tag-list"),
    path("tags/<int:pk>/", LeisureTagDetailView.as_view(), name="leisure-tag-detail"),
]
