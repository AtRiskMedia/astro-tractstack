import { TractStackAPI } from '../api';
import {
  YOUTUBE_PLAYLIST_CATEGORY,
  YOUTUBE_VIDEO_CATEGORY,
} from '@/constants/youtubeVideo';
import type {
  YouTubeLookupPlaylist,
  YouTubeLookupVideo,
} from '@/stores/youtube';
import type { ResourceConfig } from '@/types/tractstack';

export interface YouTubeChannelCard {
  id: string;
  title: string;
  avatar: string;
  connected: boolean;
  imported: number;
  youtubeWebSubStatus: string;
}

// The push subscription at YouTube's hub, as the backend reports it.
export interface YouTubePushState {
  // not_subscribed, pending, subscribed or expired.
  youtubeWebSubStatus: string;
  // RFC 3339, or empty.
  youtubeWebSubExpiresAt: string;
  youtubeWebSubLastNotificationAt: string;
}

// The owner's choices in the YouTube dashboard's Settings tab.
export interface YouTubeSettings {
  autoImport: boolean;
  autoImportGroup: string;
  trackBroadcasts: boolean;
}

export interface YouTubeSkippedVideo {
  videoId: string;
  reason: string;
}

export interface YouTubeImportResult {
  imported: ResourceConfig[];
  skipped: YouTubeSkippedVideo[];
}

// A playlist import also returns the playlist's own resource.
export interface YouTubePlaylistImportResult extends YouTubeImportResult {
  playlist: ResourceConfig;
}

// One page of the connected channel's playlists.
export interface YouTubePlaylistPage {
  playlists: YouTubeLookupPlaylist[];
  total: number;
  // Passed back as the cursor of the next page; empty on the last page.
  nextCursor: string;
}

export interface YouTubeReconcileResult {
  verified: number;
  updated: number;
  removed: number;
  // How many imported playlists were checked.
  playlists: number;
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

/**
 * Ask YouTube to send the channel's notifications to this site's backend.
 * webhookBase is PUBLIC_GO_BACKEND.
 */
export async function subscribeYouTubePush(
  tenantId: string,
  webhookBase: string
): Promise<YouTubePushState> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<YouTubePushState>(
    '/api/v1/youtube/websub/subscribe',
    { webhookBase }
  );
  if (!response.success || !response.data) {
    throw new Error(
      response.error || 'Failed to subscribe to YouTube notifications'
    );
  }
  return response.data;
}

/**
 * The stored YouTube settings
 */
export async function getYouTubeSettings(
  tenantId: string
): Promise<YouTubeSettings> {
  const api = new TractStackAPI(tenantId);
  const response = await api.get<YouTubeSettings>('/api/v1/youtube/settings');
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to load the YouTube settings');
  }
  return response.data;
}

/**
 * Store the YouTube settings; returns what is stored
 */
export async function saveYouTubeSettings(
  tenantId: string,
  settings: YouTubeSettings
): Promise<YouTubeSettings> {
  const api = new TractStackAPI(tenantId);
  const response = await api.put<YouTubeSettings>(
    '/api/v1/youtube/settings',
    settings
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to save the YouTube settings');
  }
  return response.data;
}

/**
 * One page of the connected channel's playlists, read from YouTube
 */
export async function getYouTubePlaylists(
  tenantId: string,
  cursor: string = ''
): Promise<YouTubePlaylistPage> {
  const api = new TractStackAPI(tenantId);
  const response = await api.get<YouTubePlaylistPage>(
    `/api/v1/youtube/playlists${
      cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''
    }`
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to load the playlists');
  }
  return {
    playlists: response.data.playlists || [],
    total: response.data.total || 0,
    nextCursor: response.data.nextCursor || '',
  };
}

/**
 * Import a playlist as a youtube-playlist resource together with its videos.
 * Importing an imported playlist again brings it in step with YouTube.
 */
export async function importYouTubePlaylist(
  tenantId: string,
  playlistId: string
): Promise<YouTubePlaylistImportResult> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<YouTubePlaylistImportResult>(
    '/api/v1/youtube/import',
    { playlistId }
  );
  if (!response.success || !response.data || !response.data.playlist) {
    throw new Error(response.error || 'Failed to import the playlist');
  }
  return {
    playlist: response.data.playlist,
    imported: response.data.imported || [],
    skipped: response.data.skipped || [],
  };
}

/**
 * Load every imported YouTube playlist resource, with its full optionsPayload
 */
export async function getYouTubePlaylistResources(
  tenantId: string
): Promise<ResourceConfig[]> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<{ resources: ResourceConfig[] }>(
    '/api/v1/nodes/resources',
    { categories: [YOUTUBE_PLAYLIST_CATEGORY] }
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to load imported playlists');
  }
  return response.data.resources || [];
}
