import { handleFailedResponse } from '@/utils/backend';
import { isAuthenticated } from '@/utils/auth';
import { isPageSlug } from '@/utils/safeUrl';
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
  // false for a draft, which only a signed-in admin or editor is given.
  isPublished?: boolean;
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

// The slug an old page slug moved to, or null. Asked only after a page miss.
export async function getRedirectSlug(
  slug: string,
  tenantId: string
): Promise<string | null> {
  const goBackend = import.meta.env.PUBLIC_GO_BACKEND;
  try {
    const response = await fetch(
      `${goBackend}/api/v1/redirects/${encodeURIComponent(slug)}`,
      { headers: { 'X-Tenant-ID': tenantId } }
    );
    if (!response.ok) return null;
    const data = await response.json();
    // Only a page slug: the 301 must never leave the site.
    return isPageSlug(data.toSlug) ? data.toSlug : null;
  } catch {
    return null;
  }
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
      // Someone signed in to StoryKeep sees drafts at their own address.
      ...(isAuthenticated(astro) && {
        Cookie: astro.request.headers.get('cookie') || '',
      }),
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
