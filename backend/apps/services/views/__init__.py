"""Package views của services. Re-export để giữ nguyên `from .views import ...`."""
from .permissions import IsManagerOrAdminOnly
from .catalog_views import (
    ServiceCategoryListView,
    ServiceCategoryDetailView,
    ServiceItemViewSet,
    ActiveGuestBookingsView,
)
from .service_request_viewset import ServiceRequestViewSet
from .staff_ai_views import StaffAiPhotoAnalyzeView, StaffAiTranslateView, StaffAiVoiceTranslateView

__all__ = [
    "IsManagerOrAdminOnly",
    "ServiceCategoryListView",
    "ServiceCategoryDetailView",
    "ServiceItemViewSet",
    "ActiveGuestBookingsView",
    "ServiceRequestViewSet",
    "StaffAiPhotoAnalyzeView",
    "StaffAiTranslateView",
    "StaffAiVoiceTranslateView",
]
