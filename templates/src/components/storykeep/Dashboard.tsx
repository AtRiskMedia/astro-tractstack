import { useState, useEffect } from 'react';
import { getFullBrandConfig } from '@/utils/api/brandConfig';
import { classNames } from '@/utils/helpers';
import { onBrandChange } from '@/stores/navigation';
import FreeDays from './widgets/FreeDays';
import YourStoryKeep from './widgets/YourStoryKeep';
import type { FullContentMapItem, BrandConfig } from '@/types/tractstack';

interface Tab {
  id: string;
  name: string;
  current: boolean;
}

export default function StoryKeepDashboard({
  fullContentMap,
  homeSlug,
  activeTab = 'analytics',
  role,
  initializing = false,
  brandConfig,
  onBrandConfigUpdate,
}: {
  fullContentMap: FullContentMapItem[];
  homeSlug: string;
  activeTab?: string;
  role?: string | null;
  initializing?: boolean;
  brandConfig?: BrandConfig | null;
  onBrandConfigUpdate?: (config: BrandConfig) => void;
}) {
  const [isClient, setIsClient] = useState<boolean>(false);
  const [internalBrandConfig, setInternalBrandConfig] =
    useState<BrandConfig | null>(null);
  const [loading, setLoading] = useState(false);

  // Use external brandConfig if provided, otherwise use internal state
  const currentBrandConfig = brandConfig ?? internalBrandConfig;

  const isCurrentlyInitializing =
    initializing && !currentBrandConfig?.SITE_INIT;
  // Detect if home page has title
  const homePage = fullContentMap.find((item) => item.slug === homeSlug);
  const hasTitle = !!homePage?.title?.trim();
  const shouldShowInactiveTabs = !hasTitle && !isCurrentlyInitializing;

  // Define tabs - show only branding when initializing
  const tabs: Tab[] = isCurrentlyInitializing
    ? [{ id: 'branding', name: 'Welcome to your StoryKeep', current: true }]
    : [
        {
          id: 'analytics',
          name: 'Analytics',
          current: shouldShowInactiveTabs ? false : activeTab === 'analytics',
        },
        {
          id: 'pages',
          name: 'Content',
          current: activeTab === 'pages',
        },
        {
          id: 'branding',
          name: 'Branding',
          current: activeTab === 'branding',
        },
        // Extend belongs to single-tenant installs, where the site owns its server.
        ...((role === 'admin' || role === 'editor') &&
        import.meta.env.PUBLIC_ENABLE_MULTI_TENANT !== 'true'
          ? [
              {
                id: 'extend',
                name: 'Extend',
                current: activeTab === 'extend',
              },
            ]
          : []),
        ...(role === 'admin'
          ? [
              {
                id: 'advanced',
                name: 'Advanced',
                current: activeTab === 'advanced',
              },
            ]
          : []),
        ...(currentBrandConfig?.FEATURE_STORE
          ? [
              {
                id: 'shopify',
                name: 'Shopify',
                current: activeTab === 'shopify',
              },
            ]
          : []),
        ...(currentBrandConfig?.FEATURE_BOOKINGS
          ? [
              {
                id: 'bookings',
                name: 'Bookings',
                current: activeTab === 'bookings',
              },
            ]
          : []),
        ...(currentBrandConfig?.FEATURE_VIDEO
          ? [
              {
                id: 'transcripts',
                name: 'Transcripts',
                current: activeTab === 'transcripts',
              },
            ]
          : []),
        ...(currentBrandConfig?.FEATURE_YOUTUBE
          ? [
              {
                id: 'youtube',
                name: 'YouTube',
                current: activeTab === 'youtube',
              },
            ]
          : []),
        ...(role === 'admin' || role === 'editor'
          ? [
              {
                id: 'account',
                name: 'Account',
                current: activeTab === 'account',
              },
            ]
          : []),
      ];

  useEffect(() => {
    setIsClient(true);
  }, []);

  useEffect(() => {
    // Only fetch if no external brandConfig provided and we don't have internal config
    if (!brandConfig && !internalBrandConfig && !loading) {
      setLoading(true);
      getFullBrandConfig(window.TRACTSTACK_CONFIG?.tenantId || 'default')
        .then((config) => {
          setInternalBrandConfig(config);
          // If we have a callback, also notify parent
          if (onBrandConfigUpdate) {
            onBrandConfigUpdate(config);
          }
        })
        .catch(console.error)
        .finally(() => setLoading(false));
    }
  }, [brandConfig, internalBrandConfig, loading, onBrandConfigUpdate]);

  // A feature switched on or off below adds or removes its tab at once.
  useEffect(
    () =>
      onBrandChange(() => {
        getFullBrandConfig(window.TRACTSTACK_CONFIG?.tenantId || 'default')
          .then(setInternalBrandConfig)
          .catch(console.error);
      }),
    []
  );

  if (!isClient) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-lg text-gray-600">Loading dashboard...</div>
      </div>
    );
  }

  return (
    <div className="mb-12 w-full md:mb-16">
      {role === 'admin' && currentBrandConfig && (
        <FreeDays brand={currentBrandConfig} />
      )}
      {/* Tab Navigation */}
      <div className="mb-6 border-b border-gray-200">
        <nav className="-mb-px flex flex-wrap gap-x-8" aria-label="Tabs">
          {tabs.map((tab) => (
            <a
              key={tab.id}
              href={
                tab.id === 'analytics' ? '/storykeep' : `/storykeep/${tab.id}`
              }
              className={classNames(
                tab.current
                  ? 'border-cyan-500 text-cyan-600'
                  : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700',
                'whitespace-nowrap border-b-2 px-1 py-4 text-sm font-bold'
              )}
              aria-current={tab.current ? 'page' : undefined}
            >
              {tab.name}
            </a>
          ))}
        </nav>
      </div>

      {isCurrentlyInitializing ? (
        <div className="mb-8 rounded-md border border-dashed border-orange-200 bg-orange-50 p-6">
          <div className="flex">
            <div className="flex-shrink-0">
              <span className="text-2xl">⭐</span>
            </div>
            <div className="ml-3">
              <h3 className="text-lg font-bold text-black">
                Welcome to your StoryKeep
              </h3>
              <div className="mt-2 text-sm text-mydarkgrey">
                <p>
                  Complete your site's branding configuration to get started.
                  (And update as often as you like!)
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        currentBrandConfig && (
          <YourStoryKeep
            fullContentMap={fullContentMap}
            homeSlug={homeSlug}
            brandConfig={currentBrandConfig}
            role={role}
            open={activeTab === 'analytics'}
          />
        )
      )}
    </div>
  );
}
