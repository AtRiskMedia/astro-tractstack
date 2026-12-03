import { atom, map } from 'nanostores';

// One video of the tenant's Bunny library, as the Bunny Stream API returns it.
export interface BunnyLibraryVideo {
  guid: string;
  title: string;
  length: number;
  status: number;
  dateUploaded?: string;
  thumbnailUrl?: string | null;
  storageSize?: number;
  encodeProgress?: number;
}

export const transcriptsActiveTabStore = atom<string>('imported');

export const bunnyData = atom<{
  videos: BunnyLibraryVideo[];
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  lastFetched: number;
}>({
  videos: [],
  totalItems: 0,
  currentPage: 1,
  itemsPerPage: 0,
  lastFetched: 0,
});

export const bunnyStatus = map<{
  isLoading: boolean;
  error: string | null;
}>({
  isLoading: false,
  error: null,
});

let currentAbortController: AbortController | null = null;

export async function fetchBunnyVideos(q: string = '', page: number = 1) {
  if (currentAbortController) {
    currentAbortController.abort();
  }
  currentAbortController = new AbortController();
  const signal = currentAbortController.signal;

  bunnyStatus.set({ isLoading: true, error: null });

  try {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (page > 1) params.set('page', String(page));

    const queryString = params.toString();
    const url = `/api/bunny/getVideos${queryString ? `?${queryString}` : ''}`;

    const response = await fetch(url, { signal });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Failed to fetch videos');
    }

    bunnyData.set({
      videos: result.videos || [],
      totalItems: result.totalItems || 0,
      currentPage: result.currentPage || page,
      itemsPerPage: result.itemsPerPage || 0,
      lastFetched: Date.now(),
    });

    bunnyStatus.set({ isLoading: false, error: null });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return;
    }

    console.error('Bunny fetch failed:', error);
    bunnyStatus.set({
      isLoading: false,
      error: error instanceof Error ? error.message : 'Failed to fetch videos',
    });
  }
}
