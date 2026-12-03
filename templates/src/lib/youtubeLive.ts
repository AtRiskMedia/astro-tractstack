import { getResources } from '@/lib/resources';
import { getBrandConfig } from '@/utils/api/brandConfig';
import { YOUTUBE_VIDEO_CATEGORY } from '@/constants/youtubeVideo';
import {
  currentYouTubeBroadcast,
  playableYouTubeVideos,
  type YouTubeCurrentBroadcast,
} from '@/utils/youtubeViews';

// "Is the channel broadcasting right now, and what is the video?", answered on
// the server for any page or component of a site. The browser asks the same
// through GET /api/youtube/getCurrentBroadcast.

/** How long an answer is reused before the backend is asked again. */
export const YOUTUBE_LIVE_TTL_MS = 15 * 1000;

// Whether the tenant's stored live statuses are being kept fresh
// (HAS_YOUTUBE_LIVE), per tenant, reused for YOUTUBE_LIVE_TTL_MS.
const liveFlagCache = new Map<string, { value: boolean; fetchedAt: number }>();

async function hasYouTubeLive(tenantId: string): Promise<boolean> {
  const cached = liveFlagCache.get(tenantId);
  if (cached && Date.now() - cached.fetchedAt < YOUTUBE_LIVE_TTL_MS) {
    return cached.value;
  }
  let value = false;
  try {
    const brandConfig = await getBrandConfig(tenantId);
    value = brandConfig.HAS_YOUTUBE_LIVE === true;
  } catch (error) {
    // Unknown is treated as off: a broadcast is never reported on a guess.
    console.error('Failed to read the YouTube live flag:', error);
  }
  liveFlagCache.set(tenantId, { value, fetchedAt: Date.now() });
  return value;
}

/**
 * The connected channel's current broadcast: the imported video that is live,
 * else the upcoming one that starts first, else null.
 *
 * It answers only while YouTube is connected and the owner has "Track live
 * broadcasts" on (HAS_YOUTUBE_LIVE). Otherwise nothing keeps the stored live
 * status current, and the answer is null rather than a broadcast that may
 * have ended.
 */
export async function getCurrentBroadcast(
  tenantId: string
): Promise<YouTubeCurrentBroadcast | null> {
  if (!(await hasYouTubeLive(tenantId))) return null;
  const resources = await getResources(tenantId, {
    categories: [YOUTUBE_VIDEO_CATEGORY],
    ttlMs: YOUTUBE_LIVE_TTL_MS,
  });
  return currentYouTubeBroadcast(playableYouTubeVideos(resources));
}
