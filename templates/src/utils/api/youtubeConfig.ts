import { TractStackAPI } from '../api';
import { YOUTUBE_VIDEO_CATEGORY } from '@/constants/youtubeVideo';
import type { YouTubeLookupVideo } from '@/stores/youtube';
import type { ResourceConfig } from '@/types/tractstack';

export interface YouTubeChannelCard {
  id: string;
  title: string;
  avatar: string;
  connected: boolean;
  imported: number;
}

export interface YouTubeSkippedVideo {
  videoId: string;
  reason: string;
}

export interface YouTubeImportResult {
  imported: ResourceConfig[];
  skipped: YouTubeSkippedVideo[];
}

export interface YouTubeReconcileResult {
  verified: number;
  updated: number;
  removed: number;
}

/**
 * The connected channel and how many of its videos are imported
 */
export async function getYouTubeChannel(
  tenantId: string
): Promise<YouTubeChannelCard> {
  const api = new TractStackAPI(tenantId);
  const response = await api.get<YouTubeChannelCard>('/api/v1/youtube/channel');
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to load the YouTube channel');
  }
  return response.data;
}

/**
 * Look up one video of the connected channel from a pasted URL or ID
 */
export async function resolveYouTubeVideo(
  tenantId: string,
  urlOrId: string
): Promise<YouTubeLookupVideo> {
  const api = new TractStackAPI(tenantId);
  const response = await api.get<YouTubeLookupVideo>(
    `/api/v1/youtube/videos/resolve?url=${encodeURIComponent(urlOrId)}`
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to find that video');
  }
  return response.data;
}

/**
 * Import videos as youtube-video resources (creates them, or updates the
 * existing resources from YouTube)
 */
export async function importYouTubeVideos(
  tenantId: string,
  videoIds: string[]
): Promise<YouTubeImportResult> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<YouTubeImportResult>(
    '/api/v1/youtube/import',
    { videoIds }
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to import videos');
  }
  return {
    imported: response.data.imported || [],
    skipped: response.data.skipped || [],
  };
}

/**
 * Refresh one imported video from YouTube
 */
export async function syncYouTubeVideo(
  tenantId: string,
  videoId: string
): Promise<ResourceConfig> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<ResourceConfig>(
    `/api/v1/youtube/sync/${encodeURIComponent(videoId)}`,
    {}
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to re-sync the video');
  }
  return response.data;
}

/**
 * Refresh every imported video from YouTube now
 */
export async function reconcileYouTubeVideos(
  tenantId: string
): Promise<YouTubeReconcileResult> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<YouTubeReconcileResult>(
    '/api/v1/youtube/reconcile',
    {}
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to reconcile videos');
  }
  return response.data;
}

/**
 * Load every imported YouTube video resource, with its full optionsPayload
 */
export async function getYouTubeVideoResources(
  tenantId: string
): Promise<ResourceConfig[]> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<{ resources: ResourceConfig[] }>(
    '/api/v1/nodes/resources',
    { categories: [YOUTUBE_VIDEO_CATEGORY] }
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to load imported videos');
  }
  return response.data.resources || [];
}
