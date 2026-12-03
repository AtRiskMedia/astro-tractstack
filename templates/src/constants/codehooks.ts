import type { BrandConfig } from '@/types/tractstack';

// The package's codehooks that belong to a feature. Their blades come with the
// package, so a site does not list them in its own `custom/codehooks.ts`; the
// editor offers each one only while its feature is on for the tenant.
export const featureCodeHooks: {
  id: string;
  feature: 'FEATURE_STORE' | 'FEATURE_BOOKINGS' | 'FEATURE_YOUTUBE';
}[] = [
  { id: 'shopify-product-grid', feature: 'FEATURE_STORE' },
  { id: 'shopify-service-list', feature: 'FEATURE_BOOKINGS' },
  { id: 'youtube-video-grid', feature: 'FEATURE_YOUTUBE' },
  { id: 'youtube-single', feature: 'FEATURE_YOUTUBE' },
  { id: 'youtube-latest', feature: 'FEATURE_YOUTUBE' },
  { id: 'youtube-live', feature: 'FEATURE_YOUTUBE' },
  { id: 'youtube-playlist', feature: 'FEATURE_YOUTUBE' },
];

/**
 * The codehooks the editor offers a tenant: the site's own, then the package's
 * feature codehooks whose feature is on. A feature codehook that a site still
 * lists itself is taken from here, so it follows its feature all the same.
 */
export function offeredCodeHooks(
  siteCodeHookIds: string[],
  brandConfig: BrandConfig
): string[] {
  const featureIds = new Set(featureCodeHooks.map((hook) => hook.id));
  return [
    ...siteCodeHookIds.filter((id) => !featureIds.has(id)),
    ...featureCodeHooks
      .filter((hook) => brandConfig[hook.feature] === true)
      .map((hook) => hook.id),
  ];
}
