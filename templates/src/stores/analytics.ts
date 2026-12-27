import { atom, computed } from 'nanostores';
import { TractStackAPI } from '@/utils/api';

// One choice of a belief filter: `value` is sent back to the server unchanged,
// `label` is what the pill shows.
export interface FilterValue {
  value: string;
  label: string;
}

export interface AvailableFilter {
  beliefSlug: string;
  values: FilterValue[];
}

export interface AppliedFilter {
  beliefSlug: string;
  value: string;
}

// Identities of one kind that the visitors of the range hold: new and returning, known
// and anonymous, the campaigns they came by, and the answers to each visitor question
// (q: and its slug). name is empty for the kinds every site has.
export interface SliceGroup {
  id: string;
  name: string;
  options: { value: string; name: string; visitors: number }[];
}

export interface EpinetFiltersState {
  enabled: boolean;
  visitorType: 'all' | 'anonymous' | 'known';
  selectedUserId: string | null;
  startTimeUTC: string | null;
  endTimeUTC: string | null;
  // count is the visitor's active hours in the range.
  userCounts: Array<{ id: string; count: number; isKnown: boolean }>;
  hourlyNodeActivity: Record<
    string,
    Record<
      string,
      {
        events: Record<string, number>;
        visitorIds: string[];
      }
    >
  >;
  availableFilters: AvailableFilter[];
  appliedFilters: AppliedFilter[];
  slices: SliceGroup[];
  // The visitors everything is limited to, with visitorType and appliedFilters; null is
  // everyone.
  campaign: string | null;
  arrival: 'new' | 'returning' | null;
  // The group of identities the journey chart starts with; '' is its own first step.
  splitBy: string;
  // Counts the changes of the journey's steps, each of which changes every chart.
  saved: number;
}

export type HourlyNodeActivity = EpinetFiltersState['hourlyNodeActivity'];

// The hourlyNodeActivity shape the Go analytics endpoints send: each visitor id
// once in `visitors`, and per hour and content the event counts and the indexes
// of that content's visitors.
export interface HourlyNodeActivityPayload {
  visitors?: string[];
  hours?: Record<
    string,
    Record<string, { events?: Record<string, number>; visitors?: number[] }>
  >;
}

// expandHourlyNodeActivity maps the endpoints' indexed shape back to the
// hour -> content -> { events, visitorIds } shape the table view reads.
export function expandHourlyNodeActivity(
  payload: HourlyNodeActivityPayload | null | undefined
): HourlyNodeActivity {
  const visitors = payload?.visitors ?? [];
  const result: HourlyNodeActivity = {};
  for (const [hourKey, contents] of Object.entries(payload?.hours ?? {})) {
    const hour: HourlyNodeActivity[string] = {};
    for (const [contentId, data] of Object.entries(contents)) {
      hour[contentId] = {
        events: data.events ?? {},
        visitorIds: (data.visitors ?? [])
          .map((index) => visitors[index])
          .filter((id): id is string => typeof id === 'string'),
      };
    }
    result[hourKey] = hour;
  }
  return result;
}

// The promoted epinet (the lowest id if several are promoted), else the one with the
// lowest id: the rule the server's /analytics/all uses.
export function primaryEpinetId(
  contentMap: { id: string; type: string; promoted?: boolean }[]
): string | null {
  const epinets = contentMap.filter((item) => item.type === 'Epinet');
  const promoted = epinets.filter((item) => item.promoted);
  const candidates = promoted.length > 0 ? promoted : epinets;
  if (candidates.length === 0) return null;
  return candidates.reduce((lowest, item) =>
    item.id < lowest.id ? item : lowest
  ).id;
}

export interface TenantFullContentMapState {
  data: any[];
  lastUpdated: number;
}

const tenantEpinetCustomFilters = atom<Record<string, EpinetFiltersState>>({});

const tenantFullContentMaps = atom<Record<string, TenantFullContentMapState>>(
  {}
);

function getCurrentTenantId(): string {
  const resolvedTenantId =
    (typeof window !== 'undefined' && window.TRACTSTACK_CONFIG?.tenantId) ||
    import.meta.env.PUBLIC_TENANTID ||
    'default';
  return resolvedTenantId;
}

const defaultEpinetFilters: EpinetFiltersState = {
  enabled: false,
  visitorType: 'all',
  selectedUserId: null,
  startTimeUTC: null,
  endTimeUTC: null,
  userCounts: [],
  hourlyNodeActivity: {},
  availableFilters: [],
  appliedFilters: [],
  slices: [],
  campaign: null,
  arrival: null,
  splitBy: 'campaign',
  saved: 0,
};

export const epinetCustomFilters = computed(
  tenantEpinetCustomFilters,
  (filters) => {
    const tenantId = getCurrentTenantId();
    return filters[tenantId] || defaultEpinetFilters;
  }
);

export function getEpinetCustomFilters(): EpinetFiltersState {
  return epinetCustomFilters.get();
}

export function setEpinetCustomFilters(
  tenantId: string,
  updates: Partial<EpinetFiltersState>
): void {
  const currentFilters =
    tenantEpinetCustomFilters.get()[tenantId] || defaultEpinetFilters;
  tenantEpinetCustomFilters.set({
    ...tenantEpinetCustomFilters.get(),
    [tenantId]: {
      ...currentFilters,
      ...updates,
    },
  });
}

export const fullContentMapStore = computed(tenantFullContentMaps, (maps) => {
  const tenantId = getCurrentTenantId();
  return maps[tenantId] || null;
});

export function setTenantFullContentMap(
  tenantId: string,
  data: TenantFullContentMapState
): void {
  tenantFullContentMaps.set({
    ...tenantFullContentMaps.get(),
    [tenantId]: data,
  });
}

// Synchronous in-process accessor for the warm content-map atom, keyed on an
// explicit tenantId (unlike fullContentMapStore.get(), which keys on
// getCurrentTenantId() and resolves the wrong tenant during SSR sub-requests).
// Returns [] on a cold miss; codehook blades fall back to the async
// getFullContentMap(tenantId) when this is empty.
export function getCachedFullContentMap(tenantId: string): any[] {
  return tenantFullContentMaps.get()[tenantId]?.data ?? [];
}

// StoryKeep's own list, for the server render of a page only signed-in people see: it
// holds drafts. It is fetched with the request's cookie and never put in the map above,
// which visitors' pages share.
export async function getStoryKeepContentMap(
  astro: { request: Request },
  tenantId: string
): Promise<any[]> {
  try {
    const response = await fetch(
      `${import.meta.env.PUBLIC_GO_BACKEND}/api/v1/content/full-map`,
      {
        headers: {
          'X-Tenant-ID': tenantId,
          Cookie: astro.request.headers.get('cookie') || '',
        },
      }
    );
    if (response.ok) return (await response.json()).data.data;
    console.error('Failed to fetch the StoryKeep list:', response.status);
  } catch (error) {
    console.error('Failed to fetch the StoryKeep list:', error);
  }
  return getFullContentMap(tenantId);
}

// The content map as visitors have it. In the browser of someone signed in to StoryKeep
// the server gives them their own, with drafts.
export async function getFullContentMap(tenantId: string): Promise<any[]> {
  const api = new TractStackAPI(tenantId);
  const cached = tenantFullContentMaps.get()[tenantId];

  try {
    const response = await api.getContentMapWithTimestamp(cached?.lastUpdated);

    if (response.success && response.data) {
      const newData = {
        data: response.data.data,
        lastUpdated: response.data.lastUpdated,
      };

      tenantFullContentMaps.set({
        ...tenantFullContentMaps.get(),
        [tenantId]: newData,
      });

      return newData.data;
    } else {
      const errorMsg = response.error || '';
      if (errorMsg.includes('304')) {
        return cached?.data || [];
      }
    }
  } catch (error) {
    console.error('Failed to fetch content map:', error);
  }
  return cached?.data || [];
}
