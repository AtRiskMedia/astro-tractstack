import { useEffect, useState } from 'react';
import {
  getYouTubePlaylistResources,
  getYouTubeVideoResources,
} from '@/utils/api/youtubeConfig';
import {
  playableYouTubeVideos,
  showableYouTubePlaylists,
  type YouTubeViewPlaylist,
  type YouTubeViewVideo,
} from '@/utils/youtubeViews';

interface ImportedYouTubeVideos {
  // The imported videos that can be shown and played, newest first.
  videos: YouTubeViewVideo[];
  loaded: boolean;
  error: string | null;
}

/**
 * Loads the imported YouTube videos once, for the editor's YouTube pickers.
 * Nothing is loaded while `enabled` is false.
 */
export function useImportedYouTubeVideos(
  enabled: boolean
): ImportedYouTubeVideos {
  const [videos, setVideos] = useState<YouTubeViewVideo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoaded(false);
    const tenantId =
      window.TRACTSTACK_CONFIG?.tenantId ||
      import.meta.env.PUBLIC_TENANTID ||
      'default';
    getYouTubeVideoResources(tenantId)
      .then((resources) => {
        if (cancelled) return;
        setVideos(
          playableYouTubeVideos(resources).sort(
            (a, b) => b.publishedAt - a.publishedAt
          )
        );
        setError(null);
        setLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load imported YouTube videos', err);
        setVideos([]);
        setError(
          err instanceof Error ? err.message : 'Failed to load imported videos'
        );
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { videos, loaded, error };
}

interface ImportedYouTubePlaylists {
  // The imported playlists that can be shown, by title.
  playlists: YouTubeViewPlaylist[];
  loaded: boolean;
  error: string | null;
}

/**
 * Loads the imported YouTube playlists once, for the playlist view's setup
 * panel. Nothing is loaded while `enabled` is false.
 */
export function useImportedYouTubePlaylists(
  enabled: boolean
): ImportedYouTubePlaylists {
  const [playlists, setPlaylists] = useState<YouTubeViewPlaylist[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoaded(false);
    const tenantId =
      window.TRACTSTACK_CONFIG?.tenantId ||
      import.meta.env.PUBLIC_TENANTID ||
      'default';
    getYouTubePlaylistResources(tenantId)
      .then((resources) => {
        if (cancelled) return;
        setPlaylists(
          showableYouTubePlaylists(resources).sort((a, b) =>
            a.title.localeCompare(b.title)
          )
        );
        setError(null);
        setLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load imported YouTube playlists', err);
        setPlaylists([]);
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load imported playlists'
        );
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { playlists, loaded, error };
}
