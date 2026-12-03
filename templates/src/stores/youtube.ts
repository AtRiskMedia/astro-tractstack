import { atom, map } from 'nanostores';

// One upload of the connected channel, as the backend's lookup list returns it.
export interface YouTubeLookupVideo {
  videoId: string;
  title: string;
  publishedAt: number;
  durationSeconds: number;
  thumbnailUrl: string;
  privacyStatus: string;
  embeddable: boolean;
  liveStatus: string;
  isShort: boolean;
  imported: { resourceId: string; slug: string } | null;
  // Not imported and published in the last few days.
  isNew: boolean;
}

export const youtubeActiveTabStore = atom<string>('videos');

export const youtubeData = atom<{
  videos: YouTubeLookupVideo[];
  total: number;
  uploads: number;
  cursor: number;
  nextCursor: string;
  lastFetched: number;
}>({
  videos: [],
  total: 0,
  uploads: 0,
  cursor: 0,
  nextCursor: '',
  lastFetched: 0,
});

export const youtubeStatus = map<{
  isLoading: boolean;
  error: string | null;
}>({
  isLoading: false,
  error: null,
});

let currentAbortController: AbortController | null = null;

// Loads one page of the channel's uploads. refresh asks the backend to read
// the channel from YouTube again instead of serving its cached list.
export async function fetchYouTubeVideos(
  q: string = '',
  filter: string = 'all',
  cursor: number = 0,
  refresh: boolean = false
) {
  if (currentAbortController) {
    currentAbortController.abort();
  }
  currentAbortController = new AbortController();
  const signal = currentAbortController.signal;

  youtubeStatus.set({ isLoading: true, error: null });

  try {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (filter && filter !== 'all') params.set('filter', filter);
    if (cursor > 0) params.set('cursor', String(cursor));
    if (refresh) params.set('refresh', 'true');

    const queryString = params.toString();
    const url = `/api/youtube/getVideos${queryString ? `?${queryString}` : ''}`;

    const response = await fetch(url, { signal });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Failed to fetch videos');
    }

    youtubeData.set({
      videos: result.videos || [],
      total: result.total || 0,
      uploads: result.uploads || 0,
      cursor,
      nextCursor: result.nextCursor || '',
      lastFetched: Date.now(),
    });

    youtubeStatus.set({ isLoading: false, error: null });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return;
    }

    console.error('YouTube fetch failed:', error);
    youtubeStatus.set({
      isLoading: false,
      error: error instanceof Error ? error.message : 'Failed to fetch videos',
    });
  }
}
