import type { FieldDefinition } from '@/types/tractstack';

// knownResources category holding one resource per imported YouTube video.
export const YOUTUBE_VIDEO_CATEGORY = 'youtube-video';

// Schema written to knownResources by the YouTube area CONFIG step.
// Every field later YouTube features need is defined here, up front.
export const YOUTUBE_VIDEO_SCHEMA: Record<string, FieldDefinition> = {
  videoId: { type: 'string', optional: false },
  youtubeData: { type: 'string', optional: false },
  publishedAt: { type: 'date', optional: false },
  durationSeconds: { type: 'number', optional: false },
  thumbnailUrl: { type: 'string', optional: false },
  embeddable: { type: 'boolean', optional: false, defaultValue: true },
  privacyStatus: { type: 'string', optional: false, defaultValue: 'public' },
  liveStatus: { type: 'string', optional: true, defaultValue: 'none' },
  removedOnYouTube: { type: 'boolean', optional: true, defaultValue: false },
  isShort: { type: 'boolean', optional: true, defaultValue: false },
  featured: { type: 'boolean', optional: true, defaultValue: false },
  group: { type: 'string', optional: true },
  sortOrder: { type: 'number', optional: true },
  playlist: {
    type: 'string',
    optional: true,
    belongsToCategory: 'youtube-playlist',
  },
  startSeconds: { type: 'number', optional: true },
};

// knownResources category holding one resource per imported YouTube playlist.
export const YOUTUBE_PLAYLIST_CATEGORY = 'youtube-playlist';

// Schema written to knownResources by the Playlists tab's CONFIG step.
// youtubeData holds the playlist as YouTube returned it and the ids of its
// videos in playlist order.
export const YOUTUBE_PLAYLIST_SCHEMA: Record<string, FieldDefinition> = {
  playlistId: { type: 'string', optional: false },
  youtubeData: { type: 'string', optional: false },
  itemCount: { type: 'number', optional: false },
  thumbnailUrl: { type: 'string', optional: true },
  privacyStatus: { type: 'string', optional: false, defaultValue: 'public' },
  removedOnYouTube: { type: 'boolean', optional: true, defaultValue: false },
};

// Every field of a youtube-playlist resource is the backend's. The title and
// the slug are read-only too; only the one-liner is the owner's.
export const YOUTUBE_PLAYLIST_READONLY_FIELDS: string[] = [
  'playlistId',
  'youtubeData',
  'itemCount',
  'thumbnailUrl',
  'privacyStatus',
  'removedOnYouTube',
];

// Fields the backend owns on a youtube-video resource: the video id,
// everything kept in step with YouTube, and the playlist the video belongs to,
// which only the playlist sync writes. The editor shows them read-only; the
// backend ignores any change to them. The title and the slug are read-only
// too. The one-liner and the remaining fields are the owner's.
export const YOUTUBE_VIDEO_READONLY_FIELDS: string[] = [
  'videoId',
  'youtubeData',
  'publishedAt',
  'durationSeconds',
  'thumbnailUrl',
  'embeddable',
  'privacyStatus',
  'liveStatus',
  'removedOnYouTube',
  'playlist',
];

// The kinds the lookup list can be narrowed to.
export const YOUTUBE_LOOKUP_FILTERS: { id: string; name: string }[] = [
  { id: 'all', name: 'All' },
  { id: 'long', name: 'Videos' },
  { id: 'short', name: 'Shorts' },
  { id: 'live', name: 'Live' },
  { id: 'upcoming', name: 'Upcoming' },
  { id: 'unlisted', name: 'Unlisted' },
];

// How many of the newest uploads "Import latest" offers to import.
export const YOUTUBE_IMPORT_LATEST_COUNTS: number[] = [5, 10, 25, 50];

// Where an owner turns embedding back on, in YouTube Studio's own labels.
export const YOUTUBE_EMBEDDING_HINT =
  'To turn embedding on: YouTube Studio → Content → Details → Show more → Allow embedding.';

// Formats a publish date stored as unix seconds.
export function formatYouTubeDate(seconds: unknown): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0)
    return '-';
  return new Date(seconds * 1000).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

// The same date for a <time datetime> attribute.
export function youtubeDateISO(seconds: unknown): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0)
    return undefined;
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

// The badges a video row shows, in YouTube's own words.
export function youtubeBadgeLabels(video: {
  isShort?: unknown;
  liveStatus?: unknown;
  privacyStatus?: unknown;
  embeddable?: unknown;
}): string[] {
  const labels: string[] = [];
  if (video.isShort === true) labels.push('Short');
  if (video.liveStatus === 'live') labels.push('Live');
  if (video.liveStatus === 'upcoming') labels.push('Upcoming');
  if (video.privacyStatus === 'unlisted') labels.push('Unlisted');
  if (video.privacyStatus === 'private') labels.push('Private');
  if (video.embeddable === false) labels.push('Embedding off');
  return labels;
}

// Whether a youtube-video resource can be shown and played on the site. A
// video YouTube no longer returns, one with embedding turned off and a private
// one cannot. Every YouTube view and the editor's video picker use this rule.
export function isYouTubeVideoPlayable(
  optionsPayload: Record<string, unknown> | null | undefined
): boolean {
  if (!optionsPayload) return false;
  if (typeof optionsPayload.videoId !== 'string' || !optionsPayload.videoId)
    return false;
  if (optionsPayload.removedOnYouTube === true) return false;
  if (optionsPayload.embeddable === false) return false;
  if (optionsPayload.privacyStatus === 'private') return false;
  return true;
}

// Whether a youtube-playlist resource can be shown on the site. A playlist
// YouTube no longer returns and a private one cannot. The playlist view and
// its setup panel use this rule.
export function isYouTubePlaylistShowable(
  optionsPayload: Record<string, unknown> | null | undefined
): boolean {
  if (!optionsPayload) return false;
  if (
    typeof optionsPayload.playlistId !== 'string' ||
    !optionsPayload.playlistId
  )
    return false;
  if (optionsPayload.removedOnYouTube === true) return false;
  if (optionsPayload.privacyStatus === 'private') return false;
  return true;
}
