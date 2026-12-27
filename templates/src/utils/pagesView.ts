import type { FullContentMapItem } from '@/types/tractstack';
import type { EpinetFiltersState } from '@/stores/analytics';

export interface PageInsight {
  id: string;
  visitors: number;
  // Of those visitors, how many read or watched a section, and how many clicked in one.
  readers: number;
  clickers: number;
  cameFrom: string;
  speaksTo: string[];
}

export const isSliced = (filters: EpinetFiltersState): boolean =>
  !!filters.campaign ||
  !!filters.arrival ||
  filters.visitorType !== 'all' ||
  filters.appliedFilters.length > 0;

// The pages to show, in order: by visitors, home first among equals, or by name. Side
// pages (context pages) come after the others; nothing counts their visits.
export function matchingPages(
  contentMap: FullContentMapItem[],
  options: {
    query: string;
    draftsOnly: boolean;
    byName: boolean;
    homeSlug: string;
    insights: Map<string, PageInsight> | null;
  }
): FullContentMapItem[] {
  const { draftsOnly, byName, homeSlug, insights } = options;
  const query = options.query.trim().toLowerCase();
  const side = (item: FullContentMapItem) => (item.type === 'Pane' ? 1 : 0);
  const visitors = (item: FullContentMapItem) =>
    insights?.get(item.id)?.visitors || 0;
  const home = (item: FullContentMapItem) => (item.slug === homeSlug ? 1 : 0);
  return contentMap
    .filter(
      (item) =>
        (item.type === 'StoryFragment' ||
          (item.type === 'Pane' && item.isContext === true)) &&
        (!draftsOnly || item.isPublished === false) &&
        (!query ||
          (item.title || '').toLowerCase().includes(query) ||
          item.slug.toLowerCase().includes(query))
    )
    .sort(
      (a, b) =>
        side(a) - side(b) ||
        (byName ? 0 : visitors(b) - visitors(a) || home(b) - home(a)) ||
        (a.title || a.slug).localeCompare(b.title || b.slug)
    );
}

// Why a page cannot be deleted, or '' when it can.
export function whyNotDelete(
  page: FullContentMapItem,
  homeSlug: string,
  usage: {
    isLoading: boolean;
    data: {
      status: string;
      storyFragments?: Record<string, string[]>;
    } | null;
  }
): string {
  if (page.slug === homeSlug) return 'The home page cannot be deleted.';
  const used = usage.data?.storyFragments;
  if (usage.isLoading || !used || usage.data?.status !== 'complete') {
    return 'Checking what links to this page...';
  }
  const by = used[page.id]?.length || 0;
  return by === 0
    ? ''
    : `Used in ${by} ${by === 1 ? 'place' : 'places'}, so it cannot be deleted yet.`;
}
