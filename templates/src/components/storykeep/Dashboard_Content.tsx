import { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { epinetCustomFilters } from '@/stores/analytics';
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
      hotContent?: Array<{ id: string; visitors: number }>;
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

  // The range the buttons above the cards select (ContentBrowser writes it to
  // the store); with none selected the server's default of 7 days applies.
  const { startTimeUTC, endTimeUTC } = useStore(epinetCustomFilters);

  useEffect(() => {
    // A newer range, or leaving the page, drops this fetch and its retries.
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const retryAfter = (delayMs: number) => {
      retryTimer = setTimeout(fetchContentSummary, delayMs);
    };

    const params = new URLSearchParams();
    if (startTimeUTC && endTimeUTC) {
      const now = Date.now();
      const hourMs = 1000 * 60 * 60;
      params.append(
        'startHour',
        Math.ceil((now - new Date(startTimeUTC).getTime()) / hourMs).toString()
      );
      params.append(
        'endHour',
        Math.floor((now - new Date(endTimeUTC).getTime()) / hourMs).toString()
      );
    }
    const query = params.toString();
    const endpoint = `/api/v1/analytics/content-summary${query ? `?${query}` : ''}`;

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

        const response = await api.get(endpoint);
        if (cancelled) return;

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
            retryAfter(loadingRetryDelaysMs[loadingRetries++]);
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
        if (cancelled) return;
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
          retryAfter(delayMs);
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
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [startTimeUTC, endTimeUTC]);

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
