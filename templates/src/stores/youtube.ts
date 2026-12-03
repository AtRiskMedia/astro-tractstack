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
  // A playlist's video that is not the connected channel's; it cannot be
  // imported. Always false in the uploads list.
  otherChannel: boolean;
}

// One playlist of the connected channel, as the backend's playlist list
// returns it.
export interface YouTubeLookupPlaylist {
  playlistId: string;
  title: string;
  thumbnailUrl: string;
  privacyStatus: string;
  itemCount: number;
  imported: { resourceId: string; slug: string } | null;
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

// The videos of the playlist that is open in the Playlists tab, one page at a
// time, in playlist order.
export const youtubePlaylistVideos = atom<{
  playlistId: string;
  videos: YouTubeLookupVideo[];
  total: number;
  cursor: number;
  nextCursor: string;
  isLoading: boolean;
  error: string | null;
}>({
  playlistId: '',
  videos: [],
  total: 0,
  cursor: 0,
  nextCursor: '',
  isLoading: false,
  error: null,
});

let playlistAbortController: AbortController | null = null;

// Loads one page of a playlist's videos from YouTube.
export async function fetchYouTubePlaylistVideos(
  playlistId: string,
  cursor: number = 0
) {
  if (playlistAbortController) {
    playlistAbortController.abort();
  }
  playlistAbortController = new AbortController();
  const signal = playlistAbortController.signal;

  youtubePlaylistVideos.set({
    playlistId,
    videos: [],
    total: 0,
    cursor,
    nextCursor: '',
    isLoading: true,
    error: null,
  });

  try {
    const params = new URLSearchParams({ playlistId });
    if (cursor > 0) params.set('cursor', String(cursor));

    const response = await fetch(
      `/api/youtube/getVideos?${params.toString()}`,
      { signal }
    );
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Failed to fetch the playlist videos');
    }

    youtubePlaylistVideos.set({
      playlistId,
      videos: result.videos || [],
      total: result.total || 0,
      cursor,
      nextCursor: result.nextCursor || '',
      isLoading: false,
      error: null,
    });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return;
    }

    console.error('YouTube playlist fetch failed:', error);
    youtubePlaylistVideos.set({
      playlistId,
      videos: [],
      total: 0,
      cursor,
      nextCursor: '',
      isLoading: false,
      error:
        error instanceof Error
          ? error.message
          : 'Failed to fetch the playlist videos',
    });
  }
}
