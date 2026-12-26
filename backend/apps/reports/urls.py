from django.urls import path
from .views import ReportsAnalyticsView
from .ai_views import ReportsAiInsightsView

urlpatterns = [
    path('ai-insights/', ReportsAiInsightsView.as_view(), name='reports-ai-insights'),
    path('', ReportsAnalyticsView.as_view(), name='reports-analytics'),
]
