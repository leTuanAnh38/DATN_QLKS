from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    ServiceCategoryListView,
    ServiceCategoryDetailView,
    ServiceItemViewSet,
    ActiveGuestBookingsView,
    ServiceRequestViewSet,
    StaffAiPhotoAnalyzeView,
    StaffAiTranslateView,
    StaffAiVoiceTranslateView,
)

router = DefaultRouter()
router.register(r'items', ServiceItemViewSet, basename='service-item')
router.register(r'requests', ServiceRequestViewSet, basename='service-request')
router.register(r'', ServiceItemViewSet, basename='service')

urlpatterns = [
    path('categories/', ServiceCategoryListView.as_view(), name='service-categories'),
    path('categories/<int:pk>/', ServiceCategoryDetailView.as_view(), name='service-category-detail'),
    path('my-active-bookings/', ActiveGuestBookingsView.as_view(), name='service-active-bookings'),
    path('ai-analyze-photo/', StaffAiPhotoAnalyzeView.as_view(), name='staff-ai-analyze-photo'),
    path('ai-translate/', StaffAiTranslateView.as_view(), name='staff-ai-translate'),
    path('ai-voice-translate/', StaffAiVoiceTranslateView.as_view(), name='staff-ai-voice-translate'),
    path('', include(router.urls)),
]
