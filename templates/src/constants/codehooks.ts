import type { BrandConfig } from '@/types/tractstack';

// The package's codehooks that belong to a feature. Their blades are on every
// site; the editor offers each one only while its feature is on for the tenant.
export const featureCodeHooks: {
  id: string;
  feature:
    | 'FEATURE_STORE'
    | 'FEATURE_BOOKINGS'
    | 'FEATURE_YOUTUBE'
    | 'HAS_RESEND';
}[] = [
  { id: 'contact-form', feature: 'HAS_RESEND' },
  { id: 'shopify-product-grid', feature: 'FEATURE_STORE' },
  { id: 'service-list', feature: 'FEATURE_BOOKINGS' },
  { id: 'youtube-video-grid', feature: 'FEATURE_YOUTUBE' },
  { id: 'youtube-single', feature: 'FEATURE_YOUTUBE' },
  { id: 'youtube-latest', feature: 'FEATURE_YOUTUBE' },
  { id: 'youtube-live', feature: 'FEATURE_YOUTUBE' },
  { id: 'youtube-playlist', feature: 'FEATURE_YOUTUBE' },
];

// What the picker calls a block. One of a site's own shows its id.
const CODE_HOOK_NAMES: Record<string, string> = {
  'people-list': 'People',
  'news-list': 'News',
  'events-list': 'Events',
  'questions-list': 'Questions',
  'mailing-list': 'Mailing list',
  'contact-form': 'Contact form',
  'shopify-product-grid': 'Products',
  'service-list': 'Services to book',
  'youtube-video-grid': 'YouTube: all videos',
  'youtube-single': 'YouTube: one video',
  'youtube-latest': 'YouTube: latest video',
  'youtube-live': 'YouTube: live now',
  'youtube-playlist': 'YouTube: a playlist',
  'featured-article': 'Featured page',
  'list-content': 'List of pages',
  'search-widget': 'Search',
  epinet: 'Journey chart',
};

export const codeHookName = (id: string): string => CODE_HOOK_NAMES[id] || id;

/**
 * The codehooks the editor offers a tenant: every blade of the site but those
 * whose feature is off. The mailing list is not offered to a shop without Resend: its
 * checkout asks a known email for a codeword only an email could have given.
 */
export function offeredCodeHooks(
  bladeIds: string[],
  brandConfig: BrandConfig
): string[] {
  const off = new Set(
    featureCodeHooks
      .filter((hook) => brandConfig[hook.feature] !== true)
      .map((hook) => hook.id)
  );
  if (brandConfig.FEATURE_STORE === true && brandConfig.HAS_RESEND !== true) {
    off.add('mailing-list');
  }
  return bladeIds.filter((id) => !off.has(id));
}
