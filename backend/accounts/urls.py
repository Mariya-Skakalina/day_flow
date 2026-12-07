from django.urls import path

from .views import AppearanceSettingsView, ApplicationStatusView, CsrfView, LoginView, LogoutView, MeView, RegisterView


urlpatterns = [
    path("csrf/", CsrfView.as_view(), name="csrf"),
    path("register/", RegisterView.as_view(), name="register"),
    path("login/", LoginView.as_view(), name="login"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("me/", MeView.as_view(), name="me"),
    path("status/", ApplicationStatusView.as_view(), name="application-status"),
    path("appearance/", AppearanceSettingsView.as_view(), name="appearance-settings"),
]
