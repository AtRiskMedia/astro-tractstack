import SandboxDays from '@/components/sandbox/SandboxDays';
import { goBackendUrl } from '@/utils/goBackend';
import { useState, useCallback, useMemo, Component } from 'react';
import type { ReactNode } from 'react';
import { useStore } from '@nanostores/react';
import {
  epinetCustomFilters,
  getEpinetCustomFilters,
  setEpinetCustomFilters,
  primaryEpinetId,
} from '@/stores/analytics';
import { classNames } from '@/utils/helpers';
import ArrowDownTrayIcon from '@heroicons/react/24/outline/ArrowDownTrayIcon';
import ListBulletIcon from '@heroicons/react/24/outline/ListBulletIcon';
import LeadsListModal from './LeadsListModal';
import CampaignsModal from './CampaignsModal';
import TrafficSlices from './TrafficSlices';
import EpinetSteps from './EpinetSteps';
import BuildInfoCard from './BuildInfoCard';
import DashboardActivity from './Dashboard_Activity';
import SankeyDiagram from '../codehooks/SankeyDiagram';
import EpinetDurationSelector from '../codehooks/EpinetDurationSelector';
import FetchAnalytics from './state/FetchAnalytics';
import type { PulseMetrics, SystemMetrics } from './state/FetchAnalytics';
import type { FullContentMapItem } from '@/types/tractstack';

interface StoryKeepDashboardAnalyticsProps {
  fullContentMap: FullContentMapItem[];
  homeSlug: string;
  initializing?: boolean;
  // The leads list and its download are for admins.
  role?: string | null;
}

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  { hasError: boolean }
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

// Types derived from Dashboard_Activity.tsx
interface ActivitySeries {
  id: string;
  data: Array<{ x: any; y: number }>;
}

interface DashboardData {
  stats: {
    daily: number;
    weekly: number;
    monthly: number;
  };
  line: ActivitySeries[];
  dailyAnonymous: number;
  dailyKnown: number;
  weeklyAnonymous: number;
  weeklyKnown: number;
  monthlyAnonymous: number;
  monthlyKnown: number;
  status?: string;
}

interface LeadsData {
  totalLeads: number;
  status?: string;
}

// Types derived from SankeyDiagram.tsx
interface SankeyNode {
  name: string;
  id: string;
  visitors: number;
}

interface SankeyLink {
  source: number;
  target: number;
  value: number;
}

interface EpinetData {
  steps?: { step: number; title: string }[];
  nodes: SankeyNode[];
  links: SankeyLink[];
  status?: string;
}

// Types derived from EpinetDurationSelector.tsx usage
interface UserCountItem {
  id: string;
  count: number;
}

interface AnalyticsState {
  dashboard: DashboardData | null;
  leads: LeadsData | null;
  epinet: EpinetData | null;
  userCounts: UserCountItem[];
  hourlyNodeActivity: Record<string, number>;
  pulse: PulseMetrics | null;
  system: SystemMetrics | null;
  isLoading: boolean;
  status: string;
  error: string | null;
  refreshing?: boolean;
}

const DurationSelector = ({
  currentDurationHelper,
  setStandardDuration,
}: {
  currentDurationHelper: 'daily' | 'weekly' | 'monthly' | 'custom';
  setStandardDuration: (duration: 'daily' | 'weekly' | 'monthly') => void;
}) => {
  const periods = [
    { value: 'daily', label: '24 Hours' },
    { value: 'weekly', label: '7 Days' },
    { value: 'monthly', label: '28 Days' },
  ] as const;

  return (
    <div className="mb-6 flex flex-wrap items-center gap-2">
      <span className="text-sm font-bold text-gray-900">Time Range:</span>
      {periods.map((period) => (
        <button
          key={period.value}
          onClick={() => setStandardDuration(period.value)}
          className={classNames(
            'rounded px-3 py-1 text-sm transition-colors',
            currentDurationHelper === period.value
              ? 'bg-cyan-600 font-bold text-white shadow-sm'
              : 'bg-gray-100 text-gray-700 hover:bg-cyan-100 hover:text-cyan-800'
          )}
        >
          {period.label}
        </button>
      ))}
      {currentDurationHelper === 'custom' && (
        <span className="px-3 py-1 text-sm italic text-gray-600">
          Custom range active
        </span>
      )}
    </div>
  );
};

export default function StoryKeepDashboard_Analytics({
  fullContentMap,
  homeSlug,
  initializing = false,
  role,
}: StoryKeepDashboardAnalyticsProps) {
  const $epinetCustomFilters = useStore(epinetCustomFilters);
  const [isDownloading, setIsDownloading] = useState(false);
  const [leadsOpen, setLeadsOpen] = useState(false);
  const [campaignsOpen, setCampaignsOpen] = useState(false);
  const [editingSteps, setEditingSteps] = useState(false);
  const epinetId = primaryEpinetId(fullContentMap);
  const canExportLeads = role === 'admin';

  const [analytics, setAnalytics] = useState<AnalyticsState>({
    dashboard: null,
    leads: null,
    epinet: null,
    userCounts: [],
    hourlyNodeActivity: {},
    pulse: null,
    system: null,
    isLoading: false,
    status: 'idle',
    error: null,
  });

  const handleBeliefFilterChange = (beliefSlug: string, value: string) => {
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    const currentFilters = getEpinetCustomFilters();
    let newFilters = [...(currentFilters.appliedFilters || [])];

    if (value === 'All') {
      newFilters = newFilters.filter((f) => f.beliefSlug !== beliefSlug);
    } else {
      const existingIndex = newFilters.findIndex(
        (f) => f.beliefSlug === beliefSlug
      );
      if (existingIndex > -1) {
        newFilters[existingIndex] = { beliefSlug, value };
      } else {
        newFilters.push({ beliefSlug, value });
      }
    }

    setEpinetCustomFilters(tenantId, {
      ...currentFilters,
      appliedFilters: newFilters,
    });
  };

  const currentDurationHelper = useMemo(():
    | 'daily'
    | 'weekly'
    | 'monthly'
    | 'custom' => {
    const { startTimeUTC, endTimeUTC } = $epinetCustomFilters;

    if (startTimeUTC && endTimeUTC) {
      const startTime = new Date(startTimeUTC);
      const endTime = new Date(endTimeUTC);
      const diffMs = endTime.getTime() - startTime.getTime();
      const diffHours = diffMs / (1000 * 60 * 60);

      if (Math.abs(diffHours - 24) <= 1) return 'daily';
      if (Math.abs(diffHours - 168) <= 1) return 'weekly';
      if (Math.abs(diffHours - 672) <= 1) return 'monthly';
      return 'custom';
    }

    return 'monthly';
  }, [$epinetCustomFilters.startTimeUTC, $epinetCustomFilters.endTimeUTC]);

  const setStandardDuration = useCallback(
    (newValue: 'daily' | 'weekly' | 'monthly') => {
      const nowUTC = new Date();
      const hoursBack: number =
        newValue === 'daily' ? 24 : newValue === 'weekly' ? 168 : 672;
      const startTimeUTC = new Date(
        nowUTC.getTime() - hoursBack * 60 * 60 * 1000
      );

      setEpinetCustomFilters(window.TRACTSTACK_CONFIG?.tenantId || 'default', {
        ...$epinetCustomFilters,
        enabled: true,
        startTimeUTC: startTimeUTC.toISOString(),
        endTimeUTC: nowUTC.toISOString(),
      });
    },
    [$epinetCustomFilters]
  );

  const downloadLeadsCSV = async () => {
    if (isDownloading) return;
    try {
      setIsDownloading(true);

      const config = window.TRACTSTACK_CONFIG;
      const backendUrl = goBackendUrl();
      const response = await fetch(
        `${backendUrl}/api/v1/admin/leads/download`,
        {
          method: 'GET',
          headers: {
            'X-Tenant-ID': config?.tenantId || 'default',
          },
          credentials: 'include',
        }
      );

      if (!response.ok) {
        throw new Error('Download failed');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'leads.csv';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Error downloading leads:', error);
      alert('Failed to download leads. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat().format(num);
  };

  const stats = [
    {
      name: 'Past 24 Hours',
      visitors: analytics.dashboard?.stats?.daily ?? 0,
      period: '24h',
    },
    {
      name: 'Past 7 Days',
      visitors: analytics.dashboard?.stats?.weekly ?? 0,
      period: '7d',
    },
    {
      name: 'Past 28 Days',
      visitors: analytics.dashboard?.stats?.monthly ?? 0,
      period: '28d',
    },
  ];

  if (initializing) return null;

  return (
    <div className="w-full">
      <FetchAnalytics onAnalyticsUpdate={setAnalytics} />

      <div className="mb-6">
        <h2 className="font-action text-2xl font-bold text-gray-900">
          Analytics Dashboard
          {(analytics.isLoading || analytics.status === 'loading') && (
            <span className="ml-2 text-sm font-normal text-gray-500">
              (Loading data...)
            </span>
          )}
          {analytics.refreshing && (
            <span className="ml-2 text-sm font-normal text-gray-500">
              (Updating data...)
            </span>
          )}
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Comprehensive analytics for your StoryKeep content and user engagement
        </p>
      </div>

      <TrafficSlices />

      {analytics.error && (
        <div className="mb-6 rounded-lg bg-red-50 p-4 text-red-800">
          <h4 className="font-bold">Analytics Error</h4>
          <p>{analytics.error}</p>
        </div>
      )}

      {/* Live Operations Row */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Active Visitors */}
        <div className="rounded-lg border border-gray-100 bg-white px-4 py-3 shadow-sm transition-colors hover:border-cyan-100">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-green-500"></span>
            </span>
            <dt className="text-sm font-bold text-gray-800">Active Visitors</dt>
          </div>
          <dd className="mt-2">
            <div className="text-2xl font-bold tracking-tight text-cyan-700">
              {analytics.pulse
                ? formatNumber(analytics.pulse.activeVisitors)
                : '-'}
            </div>
          </dd>
        </div>

        {/* Card 2: Traffic Velocity */}
        <div className="rounded-lg border border-gray-100 bg-white px-4 py-3 shadow-sm transition-colors hover:border-cyan-100">
          <dt className="text-sm font-bold text-gray-800">Traffic Velocity</dt>
          <dd className="mt-2">
            <div className="text-2xl font-bold tracking-tight text-cyan-700">
              {analytics.pulse && analytics.pulse.velocity !== null
                ? formatNumber(analytics.pulse.velocity)
                : '-'}{' '}
              <span className="text-sm font-normal text-gray-500">/ Hr</span>
            </div>
            <div className="mt-1 text-xs text-gray-600">
              Visitors (Last Full Hour)
            </div>
          </dd>
        </div>

        {/* Card 3: System Health */}
        <div className="rounded-lg border border-gray-100 bg-white px-4 py-3 shadow-sm transition-colors hover:border-cyan-100">
          <dt className="text-sm font-bold text-gray-800">System Health</dt>
          <dd className="mt-2">
            {analytics.system ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-2xl font-bold tracking-tight ${analytics.system.waitCount > 0 ? 'text-yellow-600' : 'text-green-600'}`}
                  >
                    {analytics.system.waitCount > 0 ? 'Busy' : 'Healthy'}
                  </span>
                </div>
                <div className="mt-1 text-xs text-gray-600">
                  DB Load:{' '}
                  {analytics.system.maxOpenConns > 0
                    ? Math.round(
                        (analytics.system.openConns /
                          analytics.system.maxOpenConns) *
                          100
                      )
                    : 0}
                  %
                </div>
              </>
            ) : (
              <div className="text-2xl font-bold text-gray-300">-</div>
            )}
          </dd>
        </div>

        {/* Card 4: Site Build */}
        <BuildInfoCard />
      </div>

      {/* Stats Cards Grid */}
      <div className="mb-6 grid grid-cols-3 gap-4">
        {stats.map((item) => {
          const period = item.period;
          let firstTimeValue = 0,
            returningValue = 0;
          switch (period) {
            case '24h':
              firstTimeValue = analytics.dashboard?.dailyAnonymous ?? 0;
              returningValue = analytics.dashboard?.dailyKnown ?? 0;
              break;
            case '7d':
              firstTimeValue = analytics.dashboard?.weeklyAnonymous ?? 0;
              returningValue = analytics.dashboard?.weeklyKnown ?? 0;
              break;
            case '28d':
              firstTimeValue = analytics.dashboard?.monthlyAnonymous ?? 0;
              returningValue = analytics.dashboard?.monthlyKnown ?? 0;
              break;
          }

          return (
            <div
              key={item.period}
              className="rounded-lg border border-gray-100 bg-white px-2 py-2.5 shadow-sm transition-colors hover:border-cyan-100 md:px-4 md:py-3"
            >
              <dt className="text-sm font-bold text-gray-800">{item.name}</dt>

              <dd className="mt-1 md:mt-2">
                <div className="flex items-end justify-between">
                  <div className="flex-1">
                    <div className="text-sm text-gray-600">Visitors</div>
                    <div className="text-2xl font-bold tracking-tight text-cyan-700">
                      {item.visitors === 0 ? '-' : formatNumber(item.visitors)}
                    </div>
                  </div>
                </div>
              </dd>

              <hr className="my-1.5 border-gray-100 md:my-3.5" />

              <dd>
                <div className="hidden items-end justify-between md:flex">
                  <div className="flex-1">
                    <div className="text-sm text-gray-600">
                      Anonymous Visitors
                    </div>
                    <div className="text-2xl font-bold tracking-tight text-cyan-700">
                      {firstTimeValue === 0
                        ? '-'
                        : formatNumber(firstTimeValue)}
                    </div>
                  </div>
                  <div className="flex-1 text-right">
                    <div className="text-sm text-gray-600">Known Leads</div>
                    <div className="text-2xl font-bold tracking-tight text-cyan-700">
                      {returningValue === 0
                        ? '-'
                        : formatNumber(returningValue)}
                    </div>
                  </div>
                </div>

                <div className="md:hidden">
                  <div className="mb-1.5">
                    <div className="text-sm text-gray-600">
                      Anonymous Visitors
                    </div>
                    <div className="text-2xl font-bold tracking-tight text-cyan-700">
                      {firstTimeValue === 0
                        ? '-'
                        : formatNumber(firstTimeValue)}
                    </div>
                  </div>
                  <div>
                    <div className="text-sm text-gray-600">Known Leads</div>
                    <div className="text-2xl font-bold tracking-tight text-cyan-700">
                      {returningValue === 0
                        ? '-'
                        : formatNumber(returningValue)}
                    </div>
                  </div>
                </div>
              </dd>
            </div>
          );
        })}

        <div className="col-span-3 rounded-lg border border-gray-100 bg-white px-4 py-3 shadow-sm transition-colors hover:border-cyan-100">
          <div className="flex items-center justify-between">
            <dt className="text-sm font-bold text-gray-800">Total Leads</dt>
            {canExportLeads && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLeadsOpen(true)}
                  className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2 py-1 text-xs font-bold text-white hover:bg-cyan-700"
                >
                  <ListBulletIcon className="h-3 w-3" />
                  View
                </button>
                <button
                  onClick={downloadLeadsCSV}
                  disabled={isDownloading}
                  className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2 py-1 text-xs font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
                >
                  <ArrowDownTrayIcon className="h-3 w-3" />
                  {isDownloading ? 'Downloading...' : 'Download'}
                </button>
              </div>
            )}
          </div>
          <dd className="mt-2">
            <div className="text-2xl font-bold tracking-tight text-cyan-700">
              {!analytics.leads?.totalLeads || analytics.leads?.totalLeads === 0
                ? '-'
                : formatNumber(analytics.leads?.totalLeads)}
            </div>
            <div className="mt-1 text-sm text-gray-600">
              Registered leads (emails collected)
            </div>
          </dd>
        </div>
      </div>

      {canExportLeads && (
        <LeadsListModal
          open={leadsOpen}
          onClose={() => setLeadsOpen(false)}
          onDownload={downloadLeadsCSV}
          isDownloading={isDownloading}
        />
      )}

      <DurationSelector
        currentDurationHelper={currentDurationHelper}
        setStandardDuration={setStandardDuration}
      />

      <div className="mb-6 overflow-hidden">
        <h3 className="mb-4 text-lg font-bold text-gray-900">
          Activity Over Time
        </h3>
        {analytics.dashboard &&
        analytics.dashboard.line &&
        analytics.dashboard.line.length > 0 ? (
          <DashboardActivity data={analytics.dashboard.line} />
        ) : (
          <div className="flex h-64 w-full items-center justify-center rounded-lg bg-gray-100">
            <div className="text-center text-gray-500">
              {analytics.isLoading || analytics.status === 'loading' ? (
                <div className="flex flex-col items-center">
                  <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-blue-600 border-r-transparent"></div>
                  <p className="mt-4">Loading activity data...</p>
                </div>
              ) : (
                'No activity data available yet'
              )}
            </div>
          </div>
        )}
      </div>

      <div className="my-8">
        <hr className="border-gray-200" />
      </div>

      <div className="mb-6 overflow-visible">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-gray-900">
            User Journey Analytics
          </h3>
          <button
            type="button"
            onClick={() => setCampaignsOpen(true)}
            className="rounded bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-cyan-700"
          >
            Campaigns
          </button>
        </div>
        <CampaignsModal
          open={campaignsOpen}
          onClose={() => setCampaignsOpen(false)}
          fullContentMap={fullContentMap}
          homeSlug={homeSlug}
        />
        {epinetId && (
          <EpinetSteps
            epinetId={epinetId}
            contentMap={fullContentMap}
            onEditing={setEditingSteps}
            onSaved={() => {
              const filters = getEpinetCustomFilters();
              setEpinetCustomFilters(
                window.TRACTSTACK_CONFIG?.tenantId || 'default',
                { ...filters, saved: filters.saved + 1 }
              );
            }}
          />
        )}

        {analytics.isLoading || analytics.status === 'loading' ? (
          <div className="flex h-96 w-full items-center justify-center rounded bg-gray-100">
            <div className="text-center">
              <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-blue-600 border-r-transparent"></div>
              <p className="mt-4 text-sm text-gray-600">
                Computing user journey data...
              </p>
            </div>
          </div>
        ) : analytics.epinet &&
          analytics.epinet.nodes &&
          analytics.epinet.links ? (
          analytics.epinet.nodes.length > 0 &&
          analytics.epinet.links.length > 0 ? (
            <ErrorBoundary
              fallback={
                <div className="rounded-lg bg-red-50 p-4 text-red-800">
                  Error rendering user flow diagram. Please check the data and
                  try again.
                </div>
              }
            >
              <div className="relative">
                {analytics.status === 'loading' && (
                  <div className="absolute right-0 top-0 rounded bg-white px-2 py-1 text-xs text-gray-500 shadow-sm">
                    Updating...
                  </div>
                )}
                <SankeyDiagram
                  data={{
                    nodes: analytics.epinet.nodes,
                    links: analytics.epinet.links,
                    steps: analytics.epinet.steps,
                  }}
                  still={editingSteps}
                  isLoading={
                    analytics.isLoading || analytics.status === 'loading'
                  }
                />
                <EpinetDurationSelector
                  fullContentMap={fullContentMap}
                  isLoading={
                    analytics.isLoading || analytics.status === 'loading'
                  }
                  hourlyNodeActivity={analytics.hourlyNodeActivity}
                  availableFilters={$epinetCustomFilters.availableFilters}
                  appliedFilters={$epinetCustomFilters.appliedFilters}
                  onBeliefFilterChange={handleBeliefFilterChange}
                  slicedAbove
                />
              </div>
            </ErrorBoundary>
          ) : (
            <>
              <div className="mt-4 rounded-lg bg-gray-50 p-4 text-gray-800">
                No matching data found with current filters. Try different
                filter settings or time ranges.
              </div>
              <EpinetDurationSelector
                fullContentMap={fullContentMap}
                isLoading={
                  analytics.isLoading || analytics.status === 'loading'
                }
                hourlyNodeActivity={analytics.hourlyNodeActivity}
                availableFilters={$epinetCustomFilters.availableFilters}
                appliedFilters={$epinetCustomFilters.appliedFilters}
                onBeliefFilterChange={handleBeliefFilterChange}
                slicedAbove
              />
            </>
          )
        ) : (
          <>
            <div className="rounded-lg bg-gray-50 p-4 text-gray-800">
              User Journey data will appear here once there's visitor activity.
              Check back after some page views have been recorded.
            </div>
            <EpinetDurationSelector
              fullContentMap={fullContentMap}
              isLoading={analytics.isLoading || analytics.status === 'loading'}
              hourlyNodeActivity={analytics.hourlyNodeActivity}
              availableFilters={$epinetCustomFilters.availableFilters}
              appliedFilters={$epinetCustomFilters.appliedFilters}
              onBeliefFilterChange={handleBeliefFilterChange}
              slicedAbove
            />
          </>
        )}
      </div>
      <SandboxDays />
    </div>
  );
}
