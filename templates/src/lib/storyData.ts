import { handleFailedResponse } from '@/utils/backend';
import type { ImpressionNode } from '@/types/compositorTypes';
import {
  computeStriping,
  parseStriping,
  type PaneStripe,
} from '@/utils/compositor/striping';

export interface StoryData {
  id: string;
  title: string;
  slug: string;
  paneIds: string[];
  codeHookTargets: Record<string, string>;
  codeHookVisibility: Record<string, boolean | string[]>;
  impressions: ImpressionNode[];
  fragments: Record<string, string>;
  menu: any;
  isHome: boolean;
  created: string;
  socialImagePath?: string | null;
  // Only on a striped page: the page's `striping` meta value, and what the
  // striping rule needs to know about each pane.
  striping?: unknown;
  stripePanes?: Record<
    string,
    { isBreak?: boolean; ownColour?: string; breakVariant?: string }
  >;
}

export async function getStoryData(
  astro: any,
  lookup: string,
  sessionId: string,
  tenantId: string
): Promise<StoryData> {
  const goBackend = import.meta.env.PUBLIC_GO_BACKEND;
  const endpoint = lookup
    ? `${goBackend}/api/v1/nodes/storyfragments/slug/${encodeURIComponent(lookup)}/personalized-payload`
    : `${goBackend}/api/v1/nodes/storyfragments/home/personalized-payload`;

  const response = await fetch(endpoint, {
    headers: {
      'X-Tenant-ID': tenantId,
      'X-TractStack-Session-ID': sessionId,
    },
  });

  const failedResponse = await handleFailedResponse(
    response,
    goBackend,
    tenantId,
    astro.url.pathname
  );
  if (failedResponse) {
    throw new Response(null, {
      status: failedResponse.status,
      statusText: failedResponse.statusText,
    });
  }

  const storyData = await response.json();

  if (storyData.isHome && lookup !== '') {
    throw astro.redirect('/');
  }

  return storyData;
}

// The inline style of each pane's container on a striped page: the pane's
// stripe behind it and, for a break, its shape colour. A pane's own colour is
// drawn over this inside the pane. Empty for a page that is not striped.
export function getStripeStyles(storyData: StoryData): Record<string, string> {
  const styles: Record<string, string> = {};
  const pair = parseStriping(storyData.striping);
  if (!pair) return styles;
  const info = storyData.stripePanes || {};
  const stripes: Record<string, PaneStripe> = computeStriping(
    (storyData.paneIds || []).map((id) => ({ id, ...(info[id] || {}) })),
    pair
  );
  Object.entries(stripes).forEach(([id, stripe]) => {
    styles[id] =
      `background-color: ${stripe.background};` +
      (stripe.fill ? ` fill: ${stripe.fill};` : '');
  });
  return styles;
}
