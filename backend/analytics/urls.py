from django.urls import path

from .views import StatisticsOverviewView


urlpatterns = [path("overview/", StatisticsOverviewView.as_view(), name="statistics-overview")]
