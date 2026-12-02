import {
  YOUTUBE_VIDEO_CATEGORY,
  isYouTubeVideoPlayable,
} from '@/constants/youtubeVideo';

// What the YouTube codehook views and their setup panels share: the video as a
// view uses it, which videos can be shown, and each view's options.

// The codehook ids of the YouTube views.
export const YOUTUBE_VIDEO_GRID_HOOK = 'youtube-video-grid';
export const YOUTUBE_SINGLE_HOOK = 'youtube-single';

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
      try {
        const data = payload.youtubeData ? JSON.parse(payload.youtubeData) : {};
        if (typeof data?.snippet?.description === 'string') {
          description = data.snippet.description;
        }
        viewCount = toNumber(data?.statistics?.viewCount);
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
  return null;
}
