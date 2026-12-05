import { useState, useEffect } from 'react';
import { TractStackAPI } from '@/utils/api';
import ContentBrowser from './controls/content/ContentBrowser';
import type { FullContentMapItem } from '@/types/tractstack';

interface StoryKeepDashboardContentProps {
  fullContentMap: FullContentMapItem[];
  homeSlug: string;
}

const StoryKeepDashboard_Content = ({
  fullContentMap,
  homeSlug,
}: StoryKeepDashboardContentProps) => {
  const [analytics, setAnalytics] = useState<{
    dashboard: {
      hotContent?: Array<{ id: string; totalEvents: number }>;
    } | null;
    isLoading: boolean;
    status: string;
    error: string | null;
  }>({
    dashboard: null,
    isLoading: false,
    status: 'idle',
    error: null,
  });

  useEffect(() => {
    let retryCount = 0;
    const maxRetries = 2;
    // While the server warms the analytics it answers status "loading"; ask
    // again after 2, 4, 8 and 16 s (30 s in all), then show no counts.
    const loadingRetryDelaysMs = [2000, 4000, 8000, 16000];
    let loadingRetries = 0;

    const fetchContentSummary = async () => {
      try {
        setAnalytics((prev) => ({ ...prev, isLoading: true, error: null }));

        const api = new TractStackAPI(
          window.TRACTSTACK_CONFIG?.tenantId || 'default'
        );

        const response = await api.get('/api/v1/analytics/content-summary');

        if (!response.success) {
          throw new Error(response.error || 'Failed to fetch content summary');
        }

        const data = response.data;

        if (data.status === 'loading') {
          if (loadingRetries < loadingRetryDelaysMs.length) {
            setAnalytics({
              dashboard: null,
              isLoading: true,
              status: 'loading',
              error: null,
            });
            setTimeout(
              fetchContentSummary,
              loadingRetryDelaysMs[loadingRetries++]
            );
          } else {
            setAnalytics({
              dashboard: { hotContent: [] },
              isLoading: false,
              status: 'empty',
              error: null,
            });
          }
          return;
        }

        // A complete answer, or older data while the server refreshes
        // ("refreshing"): show it, with no retry.
        const hasData = data.hotContent && data.hotContent.length > 0;
        setAnalytics({
          dashboard: { hotContent: data.hotContent || [] },
          isLoading: false,
          status: hasData ? 'complete' : 'empty',
          error: null,
        });
      } catch (error) {
        console.error('Content summary fetch error:', error);

        // If we have retries left, try again
        if (retryCount < maxRetries) {
          retryCount++;
          const delayMs = retryCount === 1 ? 3000 : 6000;
          setAnalytics((prev) => ({
            ...prev,
            isLoading: false,
            status: 'retrying',
            error: `Attempt ${retryCount} failed, retrying in ${delayMs / 1000}s...`,
          }));
          setTimeout(fetchContentSummary, delayMs);
        } else {
          // Max retries reached
          setAnalytics({
            dashboard: { hotContent: [] },
            isLoading: false,
            status: 'error',
            error:
              error instanceof Error
                ? error.message
                : 'Failed to load content analytics',
          });
        }
      }
    };

    fetchContentSummary();
  }, []);

  return (
    <div className="w-full">
      <ContentBrowser
        analytics={analytics}
        fullContentMap={fullContentMap}
        homeSlug={homeSlug}
      />
    </div>
  );
};

export default StoryKeepDashboard_Content;
