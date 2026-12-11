from django.urls import path

from .views import (
    ShoppingClearPurchasedView,
    ShoppingItemDeleteView,
    ShoppingItemDetailView,
    ShoppingItemListCreateView,
)


urlpatterns = [
    path("items/", ShoppingItemListCreateView.as_view(), name="shopping-item-list"),
    path("items/clear-purchased/", ShoppingClearPurchasedView.as_view(), name="shopping-clear-purchased"),
    path("items/<int:pk>/", ShoppingItemDetailView.as_view(), name="shopping-item-detail"),
    path("items/<int:pk>/delete/", ShoppingItemDeleteView.as_view(), name="shopping-item-delete"),
]
