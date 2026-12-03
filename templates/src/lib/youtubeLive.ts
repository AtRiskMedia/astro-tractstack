import { getResources } from '@/lib/resources';
import { getFeatureFlags } from '@/lib/featureFlags';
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

/**
 * The connected channel's current broadcast: the imported video that is live,
 * else the upcoming one that starts first, else null.
 *
 * It answers only while YouTube is on (FEATURE_YOUTUBE) and the owner has
 * "Track live broadcasts" on (HAS_YOUTUBE_LIVE). Otherwise nothing keeps the
 * stored live status current, and the answer is null rather than a broadcast
 * that may have ended.
 */
export async function getCurrentBroadcast(
  tenantId: string
): Promise<YouTubeCurrentBroadcast | null> {
  if (!(await getFeatureFlags(tenantId)).youtubeLive) return null;
  const resources = await getResources(tenantId, {
    categories: [YOUTUBE_VIDEO_CATEGORY],
    ttlMs: YOUTUBE_LIVE_TTL_MS,
  });
  return currentYouTubeBroadcast(playableYouTubeVideos(resources));
}
