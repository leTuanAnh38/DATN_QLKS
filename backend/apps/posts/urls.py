from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import PostViewSet
from .ai_views import PostAiGenerateView

router = DefaultRouter()
router.register(r'', PostViewSet, basename='post')

urlpatterns = [
    path('ai-generate/', PostAiGenerateView.as_view(), name='post-ai-generate'),
    path('', include(router.urls)),
]
