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

/**
 * The codehooks the editor offers a tenant: every blade of the site but those
 * whose feature is off.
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
  return bladeIds.filter((id) => !off.has(id));
}
