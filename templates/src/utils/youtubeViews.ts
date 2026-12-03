import {
  YOUTUBE_PLAYLIST_CATEGORY,
  YOUTUBE_VIDEO_CATEGORY,
  isYouTubePlaylistShowable,
  isYouTubeVideoPlayable,
} from '@/constants/youtubeVideo';

// What the YouTube codehook views and their setup panels share: the video as a
// view uses it, which videos can be shown, and each view's options.

// The codehook ids of the YouTube views.
export const YOUTUBE_VIDEO_GRID_HOOK = 'youtube-video-grid';
export const YOUTUBE_SINGLE_HOOK = 'youtube-single';
export const YOUTUBE_LATEST_HOOK = 'youtube-latest';
export const YOUTUBE_LIVE_HOOK = 'youtube-live';
export const YOUTUBE_PLAYLIST_HOOK = 'youtube-playlist';

// A resource as the codehook blades and the StoryKeep API both return it.
interface YouTubeVideoResource {
  id: string;
  title: string;
  slug: string;
  categorySlug?: string;
  optionsPayload?: any;
}

// One youtube-video resource, as the views use it.
export interface YouTubeViewVideo {
  id: string;
  slug: string;
  videoId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  isShort: boolean;
  startSeconds: number;
  publishedAt: number;
  durationSeconds: number;
  group: string;
  sortOrder: number | null;
  viewCount: number;
  // 'live', 'upcoming' or 'none', as YouTube last reported it.
  liveStatus: string;
  // When a broadcast is scheduled to start, in unix seconds; null when YouTube
  // gives no time.
  scheduledStart: number | null;
}

function toNumber(value: unknown): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0;
}

// The videos of a resource list that can be shown and played, in the order
// given. Resources of other categories, videos YouTube no longer returns,
// videos with embedding turned off and private videos are left out.
export function playableYouTubeVideos(
  resources: YouTubeVideoResource[] | null | undefined
): YouTubeViewVideo[] {
  return (resources || [])
    .filter(
      (resource) =>
        resource.categorySlug === YOUTUBE_VIDEO_CATEGORY &&
        isYouTubeVideoPlayable(resource.optionsPayload)
    )
    .map((resource) => {
      const payload = resource.optionsPayload || {};
      let description = '';
      let viewCount = 0;
      let scheduledStart: number | null = null;
      try {
        const data = payload.youtubeData ? JSON.parse(payload.youtubeData) : {};
        if (typeof data?.snippet?.description === 'string') {
          description = data.snippet.description;
        }
        viewCount = toNumber(data?.statistics?.viewCount);
        const scheduled = Date.parse(
          data?.liveStreamingDetails?.scheduledStartTime ?? ''
        );
        // YouTube gives the unix epoch for a broadcast with no schedule.
        if (Number.isFinite(scheduled) && scheduled > 0) {
          scheduledStart = Math.floor(scheduled / 1000);
        }
      } catch (e) {
        console.error('Failed to parse YouTube data', resource.id);
      }
      return {
        id: resource.id,
        slug: resource.slug,
        videoId: String(payload.videoId),
        title: resource.title,
        description,
        thumbnailUrl:
          typeof payload.thumbnailUrl === 'string' ? payload.thumbnailUrl : '',
        isShort: payload.isShort === true,
        startSeconds: Math.max(0, Math.floor(toNumber(payload.startSeconds))),
        publishedAt: toNumber(payload.publishedAt),
        durationSeconds: toNumber(payload.durationSeconds),
        group: typeof payload.group === 'string' ? payload.group : '',
        sortOrder:
          payload.sortOrder === null ||
          payload.sortOrder === undefined ||
          payload.sortOrder === ''
            ? null
            : toNumber(payload.sortOrder),
        viewCount,
        liveStatus:
          payload.liveStatus === 'live' || payload.liveStatus === 'upcoming'
            ? payload.liveStatus
            : 'none',
        scheduledStart,
      };
    });
}

// ---------------------------------------------------------------------------
// youtube-video-grid
// ---------------------------------------------------------------------------

export type YouTubeGridSort = 'newest' | 'oldest' | 'sortOrder' | 'popular';
export type YouTubeGridPlayMode = 'inline' | 'modal';

export interface YouTubeGridOptions {
  // Only videos of this group; empty for every group.
  group: string;
  // Only these videos; empty for no hand-made choice.
  slugs: string[];
  // The most columns the grid uses (2 to 4).
  columns: number;
  // The most videos shown; 0 for all.
  limit: number;
  sort: YouTubeGridSort;
  excludeShorts: boolean;
  playMode: YouTubeGridPlayMode;
}

export const YOUTUBE_GRID_SORTS: { id: YouTubeGridSort; name: string }[] = [
  { id: 'newest', name: 'Newest first' },
  { id: 'oldest', name: 'Oldest first' },
  { id: 'sortOrder', name: 'By sort order' },
  { id: 'popular', name: 'Most viewed first' },
];

export const YOUTUBE_GRID_PLAY_MODES: {
  id: YouTubeGridPlayMode;
  name: string;
}[] = [
  { id: 'inline', name: 'In the page' },
  { id: 'modal', name: 'In a pop-up' },
];

export const YOUTUBE_GRID_COLUMNS: number[] = [2, 3, 4];
export const YOUTUBE_GRID_LIMITS: number[] = [0, 2, 3, 4, 6, 8, 9, 12, 16, 24];

export function parseYouTubeGridOptions(
  parsed: Record<string, unknown> | null | undefined
): YouTubeGridOptions {
  const result: YouTubeGridOptions = {
    group: '',
    slugs: [],
    columns: 3,
    limit: 0,
    sort: 'newest',
    excludeShorts: false,
    playMode: 'inline',
  };
  if (!parsed) return result;
  if (typeof parsed.group === 'string') result.group = parsed.group;
  if (typeof parsed.slugs === 'string' && parsed.slugs) {
    result.slugs = parsed.slugs.split(',').filter(Boolean);
  }
  const columns = Math.floor(Number(parsed.columns));
  if (columns >= 2 && columns <= 4) result.columns = columns;
  const limit = Math.floor(Number(parsed.limit));
  if (limit > 0) result.limit = limit;
  const sort = YOUTUBE_GRID_SORTS.find((entry) => entry.id === parsed.sort);
  if (sort) result.sort = sort.id;
  result.excludeShorts =
    parsed.excludeShorts === true || parsed.excludeShorts === 'true';
  if (parsed.playMode === 'modal') result.playMode = 'modal';
  return result;
}

// The options JSON stored on the pane. `category` is what makes the blade load
// the imported videos.
export function buildYouTubeGridOptions(options: YouTubeGridOptions): string {
  return JSON.stringify({
    category: YOUTUBE_VIDEO_CATEGORY,
    group: options.group,
    slugs: options.slugs.join(','),
    columns: options.columns,
    limit: options.limit,
    sort: options.sort,
    excludeShorts: options.excludeShorts,
    playMode: options.playMode,
  });
}

function sortYouTubeVideos(
  videos: YouTubeViewVideo[],
  sort: YouTubeGridSort
): YouTubeViewVideo[] {
  const newestFirst = (a: YouTubeViewVideo, b: YouTubeViewVideo) =>
    b.publishedAt - a.publishedAt;
  const sorted = [...videos];
  if (sort === 'oldest') {
    sorted.sort((a, b) => a.publishedAt - b.publishedAt);
  } else if (sort === 'popular') {
    sorted.sort((a, b) => b.viewCount - a.viewCount || newestFirst(a, b));
  } else if (sort === 'sortOrder') {
    // Videos with no sort order come last, newest first.
    sorted.sort((a, b) => {
      if (a.sortOrder === null && b.sortOrder === null)
        return newestFirst(a, b);
      if (a.sortOrder === null) return 1;
      if (b.sortOrder === null) return -1;
      return a.sortOrder - b.sortOrder || newestFirst(a, b);
    });
  } else {
    sorted.sort(newestFirst);
  }
  return sorted;
}

// The videos a grid shows, in order.
export function selectYouTubeGridVideos(
  videos: YouTubeViewVideo[],
  options: YouTubeGridOptions
): YouTubeViewVideo[] {
  let selected = videos;
  if (options.slugs.length > 0) {
    selected = selected.filter((video) => options.slugs.includes(video.slug));
  }
  if (options.group) {
    selected = selected.filter((video) => video.group === options.group);
  }
  if (options.excludeShorts) {
    selected = selected.filter((video) => !video.isShort);
  }
  selected = sortYouTubeVideos(selected, options.sort);
  if (options.limit > 0) {
    selected = selected.slice(0, options.limit);
  }
  return selected;
}

// ---------------------------------------------------------------------------
// youtube-single
// ---------------------------------------------------------------------------

export interface YouTubeSingleOptions {
  slug: string;
  showDescription: boolean;
  // Where playback starts; null to use the video's own start time.
  startSeconds: number | null;
}

export function parseYouTubeSingleOptions(
  parsed: Record<string, unknown> | null | undefined
): YouTubeSingleOptions {
  const result: YouTubeSingleOptions = {
    slug: '',
    showDescription: true,
    startSeconds: null,
  };
  if (!parsed) return result;
  if (typeof parsed.slug === 'string') result.slug = parsed.slug;
  result.showDescription = !(
    parsed.showDescription === false || parsed.showDescription === 'false'
  );
  if (
    parsed.startSeconds !== undefined &&
    parsed.startSeconds !== null &&
    parsed.startSeconds !== ''
  ) {
    const seconds = Math.floor(Number(parsed.startSeconds));
    if (Number.isFinite(seconds) && seconds >= 0) result.startSeconds = seconds;
  }
  return result;
}

// The options JSON stored on the pane. `slug` is what makes the blade load the
// chosen video.
export function buildYouTubeSingleOptions(
  options: YouTubeSingleOptions
): string {
  return JSON.stringify({
    slug: options.slug,
    showDescription: options.showDescription,
    startSeconds: options.startSeconds === null ? '' : options.startSeconds,
  });
}

// ---------------------------------------------------------------------------
// youtube-latest
// ---------------------------------------------------------------------------

export type YouTubeLatestLayout = 'grid' | 'row';

export interface YouTubeLatestOptions {
  // How many of the newest videos are shown.
  limit: number;
  excludeShorts: boolean;
  layout: YouTubeLatestLayout;
}

export const YOUTUBE_LATEST_LIMITS: number[] = [1, 2, 3, 4, 6, 8, 9, 12];

export const YOUTUBE_LATEST_LAYOUTS: {
  id: YouTubeLatestLayout;
  name: string;
}[] = [
  { id: 'grid', name: 'Grid' },
  { id: 'row', name: 'One row that scrolls sideways' },
];

export function parseYouTubeLatestOptions(
  parsed: Record<string, unknown> | null | undefined
): YouTubeLatestOptions {
  const result: YouTubeLatestOptions = {
    limit: 6,
    excludeShorts: false,
    layout: 'grid',
  };
  if (!parsed) return result;
  const limit = Math.floor(Number(parsed.limit));
  if (limit > 0) result.limit = limit;
  result.excludeShorts =
    parsed.excludeShorts === true || parsed.excludeShorts === 'true';
  if (parsed.layout === 'row') result.layout = 'row';
  return result;
}

// The options JSON stored on the pane. `category` is what makes the blade load
// the imported videos.
export function buildYouTubeLatestOptions(
  options: YouTubeLatestOptions
): string {
  return JSON.stringify({
    category: YOUTUBE_VIDEO_CATEGORY,
    limit: options.limit,
    excludeShorts: options.excludeShorts,
    layout: options.layout,
  });
}

// The newest videos, newest first. A broadcast that is live or still upcoming
// is never one of them.
export function selectYouTubeLatestVideos(
  videos: YouTubeViewVideo[],
  options: YouTubeLatestOptions
): YouTubeViewVideo[] {
  const selected = videos.filter(
    (video) =>
      video.liveStatus === 'none' && !(options.excludeShorts && video.isShort)
  );
  return sortYouTubeVideos(selected, 'newest').slice(0, options.limit);
}

// ---------------------------------------------------------------------------
// youtube-live and the current broadcast
// ---------------------------------------------------------------------------

// The channel's current broadcast, as the core helper and its public route
// return it. Nothing else about the video leaves them.
export interface YouTubeCurrentBroadcast {
  videoId: string;
  title: string;
  thumbnailUrl: string;
  state: 'live' | 'upcoming';
  // The scheduled start in unix seconds. An upcoming broadcast always has one;
  // it is null for a live broadcast YouTube gives no time for.
  scheduledStart: number | null;
}

// How long after its scheduled start an upcoming broadcast that has not gone
// live is still treated as about to start. YouTube keeps a scheduled stream
// that never started as upcoming, and past this it is no longer shown.
export const YOUTUBE_UPCOMING_LATE_SECONDS = 3 * 60 * 60;

// The current broadcast among the given playable videos, at the time `now` (in
// milliseconds): the one that is live. Failing that, the upcoming one that
// starts soonest; failing that, the one whose start passed most recently, while
// it is no more than YOUTUBE_UPCOMING_LATE_SECONDS late. Else none.
//
// An upcoming broadcast with no scheduled time is never the current one: a
// channel that has streamed keeps such a broadcast permanently, ready for its
// next "go live", and it says nothing about when the channel streams next.
export function currentYouTubeBroadcast(
  videos: YouTubeViewVideo[],
  now: number = Date.now()
): YouTubeCurrentBroadcast | null {
  const newestFirst = sortYouTubeVideos(videos, 'newest');
  let current = newestFirst.find((video) => video.liveStatus === 'live');
  if (!current) {
    const nowSeconds = Math.floor(now / 1000);
    const scheduled = newestFirst.filter(
      (video): video is YouTubeViewVideo & { scheduledStart: number } =>
        video.liveStatus === 'upcoming' && video.scheduledStart !== null
    );
    current =
      scheduled
        .filter((video) => video.scheduledStart > nowSeconds)
        .sort((a, b) => a.scheduledStart - b.scheduledStart)[0] ??
      scheduled
        .filter(
          (video) =>
            video.scheduledStart <= nowSeconds &&
            nowSeconds - video.scheduledStart <= YOUTUBE_UPCOMING_LATE_SECONDS
        )
        .sort((a, b) => b.scheduledStart - a.scheduledStart)[0];
  }
  if (!current) return null;
  return {
    videoId: current.videoId,
    title: current.title,
    thumbnailUrl: current.thumbnailUrl,
    state: current.liveStatus === 'live' ? 'live' : 'upcoming',
    scheduledStart: current.scheduledStart,
  };
}

// The current broadcast as a video YouTubeEmbed can play.
export function youtubeBroadcastVideo(
  broadcast: YouTubeCurrentBroadcast
): YouTubeViewVideo {
  return {
    id: broadcast.videoId,
    slug: '',
    videoId: broadcast.videoId,
    title: broadcast.title,
    description: '',
    thumbnailUrl: broadcast.thumbnailUrl,
    isShort: false,
    startSeconds: 0,
    publishedAt: 0,
    durationSeconds: 0,
    group: '',
    sortOrder: null,
    viewCount: 0,
    liveStatus: broadcast.state,
    scheduledStart: broadcast.scheduledStart,
  };
}

// How often an open page asks for the current broadcast again.
export const YOUTUBE_LIVE_POLL_MS = 20 * 1000;

// The options JSON stored on a youtube-live pane. The view has no settings; a
// pane needs a payload for its panel to be shown in the editor.
export const YOUTUBE_LIVE_OPTIONS = JSON.stringify({});

// ---------------------------------------------------------------------------
// youtube-playlist
// ---------------------------------------------------------------------------

// One youtube-playlist resource, as the playlist view uses it.
export interface YouTubeViewPlaylist {
  id: string;
  slug: string;
  title: string;
  // The video ids of the playlist's members, in playlist order.
  videoIds: string[];
}

// The playlists of a resource list that can be shown. Resources of other
// categories, playlists YouTube no longer returns and private playlists are
// left out.
export function showableYouTubePlaylists(
  resources: YouTubeVideoResource[] | null | undefined
): YouTubeViewPlaylist[] {
  return (resources || [])
    .filter(
      (resource) =>
        resource.categorySlug === YOUTUBE_PLAYLIST_CATEGORY &&
        isYouTubePlaylistShowable(resource.optionsPayload)
    )
    .map((resource) => {
      let videoIds: string[] = [];
      try {
        const data = resource.optionsPayload?.youtubeData
          ? JSON.parse(resource.optionsPayload.youtubeData)
          : {};
        if (Array.isArray(data?.videoIds)) {
          videoIds = data.videoIds.filter(
            (videoId: unknown): videoId is string =>
              typeof videoId === 'string' && videoId !== ''
          );
        }
      } catch (e) {
        console.error('Failed to parse YouTube playlist data', resource.id);
      }
      return {
        id: resource.id,
        slug: resource.slug,
        title: resource.title,
        videoIds,
      };
    });
}

export interface YouTubePlaylistOptions {
  // The slug of the imported playlist to play; empty to play a group.
  playlist: string;
  // The group to play when no playlist is chosen.
  group: string;
  // Play the next video by itself when one ends.
  autoAdvance: boolean;
  // Number the videos in the list beside the player.
  showIndex: boolean;
}

export function parseYouTubePlaylistOptions(
  parsed: Record<string, unknown> | null | undefined
): YouTubePlaylistOptions {
  const result: YouTubePlaylistOptions = {
    playlist: '',
    group: '',
    autoAdvance: true,
    showIndex: true,
  };
  if (!parsed) return result;
  if (typeof parsed.playlist === 'string') result.playlist = parsed.playlist;
  if (typeof parsed.group === 'string') result.group = parsed.group;
  result.autoAdvance = !(
    parsed.autoAdvance === false || parsed.autoAdvance === 'false'
  );
  result.showIndex = !(
    parsed.showIndex === false || parsed.showIndex === 'false'
  );
  return result;
}

// The options JSON stored on the pane. `category` is what makes the blade load
// the imported videos and playlists; the playlist is picked by its slug in the
// view.
export function buildYouTubePlaylistOptions(
  options: YouTubePlaylistOptions
): string {
  return JSON.stringify({
    category: `${YOUTUBE_VIDEO_CATEGORY}|${YOUTUBE_PLAYLIST_CATEGORY}`,
    playlist: options.playlist,
    group: options.group,
    autoAdvance: options.autoAdvance,
    showIndex: options.showIndex,
  });
}

// The videos a playlist view plays, in order: the chosen playlist's member
// videos in playlist order, or the chosen group's videos by sort order. A
// member that is not imported or cannot be played is left out.
export function selectYouTubePlaylistVideos(
  videos: YouTubeViewVideo[],
  playlists: YouTubeViewPlaylist[],
  options: YouTubePlaylistOptions
): YouTubeViewVideo[] {
  if (options.playlist) {
    const playlist = playlists.find(
      (candidate) => candidate.slug === options.playlist
    );
    if (!playlist) return [];
    const byVideoId = new Map(videos.map((video) => [video.videoId, video]));
    return playlist.videoIds
      .map((videoId) => byVideoId.get(videoId))
      .filter((video): video is YouTubeViewVideo => video !== undefined);
  }
  if (options.group) {
    return sortYouTubeVideos(
      videos.filter((video) => video.group === options.group),
      'sortOrder'
    );
  }
  return [];
}

// ---------------------------------------------------------------------------

// Parses the options JSON a blade hands its view.
export function parseCodeHookOptionsJSON(
  optionsStr: string | undefined
): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(optionsStr || '{}');
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    return null;
  }
}

// The options a newly added YouTube view starts with, or null for a hook that
// is not a YouTube view.
export function youtubeCodeHookDefaultOptions(hookId: string): string | null {
  if (hookId === YOUTUBE_VIDEO_GRID_HOOK) {
    return buildYouTubeGridOptions(parseYouTubeGridOptions(null));
  }
  if (hookId === YOUTUBE_SINGLE_HOOK) {
    return buildYouTubeSingleOptions(parseYouTubeSingleOptions(null));
  }
  if (hookId === YOUTUBE_LATEST_HOOK) {
    return buildYouTubeLatestOptions(parseYouTubeLatestOptions(null));
  }
  if (hookId === YOUTUBE_LIVE_HOOK) {
    return YOUTUBE_LIVE_OPTIONS;
  }
  if (hookId === YOUTUBE_PLAYLIST_HOOK) {
    return buildYouTubePlaylistOptions(parseYouTubePlaylistOptions(null));
  }
  return null;
}
