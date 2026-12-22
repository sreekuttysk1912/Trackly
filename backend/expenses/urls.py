
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views

router = DefaultRouter()

# Expenses API
router.register(
    "expenses",
    views.ExpenseViewSet,
    basename="expense"
)

# Groups API
router.register(
    "groups",
    views.GroupViewSet,
    basename="group"
)

# Group invitations API
router.register(
    "invitations",
    views.GroupInvitationViewSet,
    basename="invitation"
)

urlpatterns = [
    # User Profile API
    path(
        "profile/",
        views.user_profile,
        name="user_profile"
    ),

    # Notifications API
    path(
        "notifications/",
        views.notifications_api,
        name="notifications"
    ),
    path(
        "notifications/check-budget/",
        views.check_budget_notification,
        name="check_budget_notification"
    ),
    path(
        "notifications/<int:notification_id>/read/",
        views.mark_notification_read,
        name="mark_notification_read"
    ),

    # Expenses, Groups and Invitations APIs
    path("", include(router.urls)),

    # User Registration API
    path(
        "register/",
        views.register_user,
        name="register"
    ),

    # User Login API
    path(
        "login/",
        views.login_user,
        name="login"
    ),

    # Receipt OCR API
    path(
        "ocr/scan/",
        views.scan_receipt,
        name="scan_receipt"
    ),

    # User Settings API
    path(
        "settings/",
        views.user_settings,
        name="user_settings"
    ),
]
