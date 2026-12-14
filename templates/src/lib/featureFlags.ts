import { getBrandConfig } from '@/utils/api/brandConfig';

// What the site's features allow a public pane to show, read on the server
// from the brand config. The rules themselves are the backend's; this only
// carries its answers to the codehook blades.

/** How long an answer is reused before the backend is asked again. */
export const FEATURE_FLAGS_TTL_MS = 15 * 1000;

export interface FeatureFlags {
  /** Store is on (FEATURE_STORE). */
  store: boolean;
  /** Bookings is on (FEATURE_BOOKINGS). */
  bookings: boolean;
  /** The pages show the imported YouTube videos (FEATURE_YOUTUBE_VIEWS). */
  youtubeViews: boolean;
  /**
   * YouTube is on and the stored live statuses are being kept fresh
   * (FEATURE_YOUTUBE and HAS_YOUTUBE_LIVE).
   */
  youtubeLive: boolean;
  /** Resend is connected, so the contact form can send (HAS_RESEND). */
  contact: boolean;
}

const flagsCache = new Map<
  string,
  { value: FeatureFlags; fetchedAt: number }
>();

export async function getFeatureFlags(tenantId: string): Promise<FeatureFlags> {
  const cached = flagsCache.get(tenantId);
  if (cached && Date.now() - cached.fetchedAt < FEATURE_FLAGS_TTL_MS) {
    return cached.value;
  }
  // Unknown is treated as off: a pane is never shown on a guess.
  let value: FeatureFlags = {
    store: false,
    bookings: false,
    youtubeViews: false,
    youtubeLive: false,
    contact: false,
  };
  try {
    const brandConfig = await getBrandConfig(tenantId);
    value = {
      store: brandConfig.FEATURE_STORE === true,
      bookings: brandConfig.FEATURE_BOOKINGS === true,
      youtubeViews: brandConfig.FEATURE_YOUTUBE_VIEWS === true,
      youtubeLive:
        brandConfig.FEATURE_YOUTUBE === true &&
        brandConfig.HAS_YOUTUBE_LIVE === true,
      contact: brandConfig.HAS_RESEND === true,
    };
  } catch (error) {
    console.error('Failed to read the feature flags:', error);
  }
  flagsCache.set(tenantId, { value, fetchedAt: Date.now() });
  return value;
}
