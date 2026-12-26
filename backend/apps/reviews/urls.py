from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import ReviewViewSet
from .ai_views import ReviewAiReplySuggestView, ReviewAiSummaryView

router = DefaultRouter()
router.register(r'', ReviewViewSet, basename='review')

urlpatterns = [
    path('ai-summary/', ReviewAiSummaryView.as_view(), name='review-ai-summary'),
    path('<int:pk>/ai-suggest-reply/', ReviewAiReplySuggestView.as_view(), name='review-ai-suggest-reply'),
    path('', include(router.urls)),
]
