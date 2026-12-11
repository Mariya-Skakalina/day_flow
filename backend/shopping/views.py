from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import ShoppingItem
from .serializers import ShoppingItemSerializer


def save_item(serializer, **extra):
    # страховка от гонки: в БД есть unique-ограничение на некупленные названия
    name = serializer.validated_data.get("name") or serializer.instance.name
    try:
        with transaction.atomic():
            serializer.save(**extra)
    except IntegrityError:
        raise ValidationError({"name": f"«{name}» уже в списке покупок."}) from None


class ShoppingItemListCreateView(generics.ListCreateAPIView):
    serializer_class = ShoppingItemSerializer

    def get_queryset(self):
        return ShoppingItem.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        save_item(serializer, owner=self.request.user)


class ShoppingItemDetailView(generics.RetrieveUpdateAPIView):
    serializer_class = ShoppingItemSerializer

    def get_queryset(self):
        return ShoppingItem.objects.filter(owner=self.request.user)

    def perform_update(self, serializer):
        save_item(serializer)


class ShoppingItemDeleteView(APIView):
    def delete(self, request, pk):
        item = get_object_or_404(ShoppingItem, pk=pk, owner=request.user)
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ShoppingClearPurchasedView(APIView):
    @transaction.atomic
    def post(self, request):
        deleted, _ = ShoppingItem.objects.filter(owner=request.user, purchased=True).delete()
        return Response({"deleted": deleted})
