import { useCallback, useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import ChevronRightIcon from '@heroicons/react/24/outline/ChevronRightIcon';
import ChevronLeftIcon from '@heroicons/react/24/outline/ChevronLeftIcon';
import ArrowPathIcon from '@heroicons/react/24/outline/ArrowPathIcon';
import {
  youtubePlaylistVideos,
  fetchYouTubePlaylistVideos,
  type YouTubeLookupPlaylist,
} from '@/stores/youtube';
import { getYouTubePlaylists } from '@/utils/api/youtubeConfig';
import {
  YouTubeLookupHead,
  YouTubeLookupRow,
  youtubeLookupPrimaryButton as primaryButton,
  youtubeLookupSecondaryButton as secondaryButton,
} from './YouTubeLookupRows';
import type { ResourceConfig } from '@/types/tractstack';

interface YouTubePlaylistsTableProps {
  // Every imported playlist resource.
  playlists: ResourceConfig[];
  // Imported video resources by YouTube video id.
  importedByVideoId: Map<string, ResourceConfig>;
  // What is in progress: a video id, youtubePlaylistBusyKey(id), another key,
  // or null.
  busyKey: string | null;
  // Imports the playlist with its videos, or brings an imported one in step
  // with YouTube.
  onImportPlaylist: (playlist: YouTubeLookupPlaylist) => void;
  onEditPlaylist: (resource: ResourceConfig) => void;
  onUnlinkPlaylist: (resource: ResourceConfig) => void;
  onImport: (videoIds: string[], openEditor: boolean) => void;
  onEdit: (resourceId: string) => void;
  onSync: (videoId: string) => void;
  onUnlink: (resource: ResourceConfig) => void;
}

const PAGE_SIZE = 50;

// The busy key of a playlist that is being imported or re-synced.
export function youtubePlaylistBusyKey(playlistId: string): string {
  return `playlist:${playlistId}`;
}

const badgeClass =
  'inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-700';
const headClass =
  'px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500';

export default function YouTubePlaylistsTable({
  playlists,
  importedByVideoId,
  busyKey,
  onImportPlaylist,
  onEditPlaylist,
  onUnlinkPlaylist,
  onImport,
  onEdit,
  onSync,
  onUnlink,
}: YouTubePlaylistsTableProps) {
  const members = useStore(youtubePlaylistVideos);

  const [rows, setRows] = useState<YouTubeLookupPlaylist[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openPlaylistId, setOpenPlaylistId] = useState('');

  // Loads the first page, or the page after the ones already shown.
  const load = useCallback(async (cursor: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
      const page = await getYouTubePlaylists(tenantId, cursor);
      setRows((current) =>
        cursor ? [...current, ...page.playlists] : page.playlists
      );
      setTotal(page.total);
      setNextCursor(page.nextCursor);
    } catch (err) {
      console.error('Failed to load YouTube playlists', err);
      setError(
        err instanceof Error ? err.message : 'Failed to load the playlists'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load('');
  }, [load]);

  const isBusy = busyKey !== null;

  // "Imported" is taken from the imported resources, never from the list
  // YouTube returned.
  const importedByPlaylistId = new Map<string, ResourceConfig>();
  playlists.forEach((resource) => {
    const playlistId = resource.optionsPayload?.playlistId;
    if (typeof playlistId === 'string' && playlistId) {
      importedByPlaylistId.set(playlistId, resource);
    }
  });
  const removed = playlists.filter(
    (resource) => resource.optionsPayload?.removedOnYouTube === true
  );

  const toggleOpen = (playlistId: string) => {
    if (openPlaylistId === playlistId) {
      setOpenPlaylistId('');
      return;
    }
    setOpenPlaylistId(playlistId);
    void fetchYouTubePlaylistVideos(playlistId, 0);
  };

  const renderMembers = (playlistId: string) => {
    // The store holds one playlist's videos at a time.
    const isCurrent = members.playlistId === playlistId;
    if (!isCurrent || members.isLoading) {
      return (
        <div className="px-6 py-8 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-cyan-600"></div>
          <p className="mt-2 text-sm text-gray-500">
            Loading the playlist's videos from YouTube...
          </p>
        </div>
      );
    }
    if (members.error) {
      return (
        <div className="px-6 py-8 text-center font-bold text-red-600">
          {members.error}
        </div>
      );
    }
    if (members.total === 0) {
      return (
        <div className="px-6 py-8 text-center text-sm text-gray-500">
          This playlist has no videos.
        </div>
      );
    }
    const firstShown = members.cursor + 1;
    const lastShown = Math.min(members.cursor + PAGE_SIZE, members.total);
    return (
      <div className="space-y-4">
        <p className="text-xs text-gray-500">
          The playlist's videos in playlist order. Videos that are private,
          deleted or from another channel are not imported with the playlist.
        </p>
        <div className="overflow-x-auto shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
          <table className="min-w-full divide-y divide-gray-300">
            <YouTubeLookupHead />
            <tbody className="divide-y divide-gray-200 bg-white">
              {members.videos.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-8 text-center text-sm text-gray-500"
                  >
                    YouTube returned none of the videos in this part of the
                    playlist.
                  </td>
                </tr>
              ) : (
                members.videos.map((video) => (
                  <YouTubeLookupRow
                    key={video.videoId}
                    video={video}
                    imported={importedByVideoId.get(video.videoId)}
                    busyKey={busyKey}
                    onImport={onImport}
                    onEdit={onEdit}
                    onSync={onSync}
                    onUnlink={onUnlink}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
        {members.total > PAGE_SIZE && (
          <div className="flex items-center justify-center space-x-4">
            <button
              onClick={() =>
                void fetchYouTubePlaylistVideos(
                  playlistId,
                  Math.max(0, members.cursor - PAGE_SIZE)
                )
              }
              disabled={members.cursor <= 0}
              className="flex items-center gap-1 rounded px-3 py-2 text-sm font-bold text-gray-700 transition-colors hover:text-cyan-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronLeftIcon className="h-4 w-4" />
              Previous
            </button>
            <span className="text-sm text-gray-500">
              {firstShown}–{lastShown} of {members.total}
            </span>
            <button
              onClick={() =>
                void fetchYouTubePlaylistVideos(
                  playlistId,
                  Number(members.nextCursor)
                )
              }
              disabled={members.nextCursor === ''}
              className="flex items-center gap-1 rounded px-3 py-2 text-sm font-bold text-gray-700 transition-colors hover:text-cyan-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
              <ChevronRightIcon className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderThumbnail = (url: unknown) =>
    typeof url === 'string' && url ? (
      <img
        src={url}
        alt=""
        loading="lazy"
        className="h-12 w-20 flex-shrink-0 rounded bg-gray-100 object-cover"
      />
    ) : (
      <div className="h-12 w-20 flex-shrink-0 rounded bg-gray-100" />
    );

  const renderPlaylist = (playlist: YouTubeLookupPlaylist) => {
    const imported = importedByPlaylistId.get(playlist.playlistId);
    const isPrivate = playlist.privacyStatus === 'private';
    const isOpen = openPlaylistId === playlist.playlistId;
    const rowBusy = busyKey === youtubePlaylistBusyKey(playlist.playlistId);

    return [
      <tr key={playlist.playlistId} className="hover:bg-gray-50">
        <td className="px-3 py-4">
          <div className="flex items-center gap-3">
            {renderThumbnail(playlist.thumbnailUrl)}
            <div className="min-w-0">
              <div
                className="max-w-xs truncate font-bold text-gray-900"
                title={playlist.title}
              >
                {playlist.title}
              </div>
              {(imported ||
                isPrivate ||
                playlist.privacyStatus === 'unlisted') && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {imported && (
                    <span className="inline-flex items-center rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-bold text-cyan-700 ring-1 ring-inset ring-cyan-200">
                      Imported ✓
                    </span>
                  )}
                  {isPrivate && <span className={badgeClass}>Private</span>}
                  {playlist.privacyStatus === 'unlisted' && (
                    <span className={badgeClass}>Unlisted</span>
                  )}
                </div>
              )}
              {imported && isPrivate && (
                <p className="mt-1 max-w-xs text-xs text-amber-800">
                  This playlist is private on YouTube, so it is not shown on
                  your site.
                </p>
              )}
            </div>
          </div>
        </td>
        <td className="whitespace-nowrap px-3 py-4 text-sm text-gray-500">
          {playlist.itemCount} {playlist.itemCount === 1 ? 'video' : 'videos'}
        </td>
        <td className="whitespace-nowrap px-3 py-4 text-right text-sm font-bold">
          <div className="flex justify-end gap-2">
            <button
              onClick={() => toggleOpen(playlist.playlistId)}
              className={secondaryButton}
              aria-expanded={isOpen}
            >
              {isOpen ? 'Hide videos' : 'Show videos'}
            </button>
            {imported ? (
              <>
                <button
                  onClick={() => onEditPlaylist(imported)}
                  disabled={isBusy}
                  className={secondaryButton}
                >
                  Edit
                </button>
                <button
                  onClick={() => onImportPlaylist(playlist)}
                  disabled={isBusy}
                  className={secondaryButton}
                  title="Read this playlist again from YouTube and update its resource, its order and its videos"
                >
                  {rowBusy ? 'Working...' : 'Re-sync'}
                </button>
                <button
                  onClick={() => onUnlinkPlaylist(imported)}
                  disabled={isBusy}
                  className={secondaryButton}
                  title="Remove this playlist from StoryKeep. Its videos stay imported. Nothing changes on YouTube."
                >
                  Unlink
                </button>
              </>
            ) : (
              <button
                onClick={() => onImportPlaylist(playlist)}
                disabled={isBusy || isPrivate}
                className={primaryButton}
                title={
                  isPrivate
                    ? 'Private playlists cannot be imported. Make the playlist public or unlisted on YouTube first.'
                    : 'Import this playlist and its videos as resources'
                }
              >
                {rowBusy ? 'Importing...' : 'Import playlist'}
              </button>
            )}
          </div>
        </td>
      </tr>,
      isOpen && (
        <tr key={`${playlist.playlistId}-videos`}>
          <td colSpan={3} className="bg-gray-50 px-3 py-4">
            {renderMembers(playlist.playlistId)}
          </td>
        </tr>
      ),
    ];
  };

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-gray-600">
            {isLoading && rows.length === 0
              ? 'Loading playlists from YouTube...'
              : `${total} ${total === 1 ? 'playlist' : 'playlists'} on your channel.`}
          </p>
          <button
            onClick={() => void load('')}
            disabled={isLoading}
            className="inline-flex items-center rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
            title="Read the channel's playlists from YouTube again"
          >
            <ArrowPathIcon
              className={`mr-1.5 h-5 w-5 ${isLoading ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
          <table className="min-w-full divide-y divide-gray-300">
            <thead className="bg-gray-50">
              <tr>
                <th className={headClass}>Playlist</th>
                <th className={headClass}>Videos</th>
                <th className="relative px-3 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {error ? (
                <tr>
                  <td colSpan={3} className="px-6 py-12 text-center">
                    <div className="font-bold text-red-600">{error}</div>
                  </td>
                </tr>
              ) : isLoading && rows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-6 py-12 text-center">
                    <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-cyan-600"></div>
                    <p className="mt-2 text-sm text-gray-500">
                      Loading playlists from YouTube...
                    </p>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-6 py-12 text-center text-gray-500"
                  >
                    This channel has no playlists yet.
                  </td>
                </tr>
              ) : (
                rows.map((playlist) => renderPlaylist(playlist))
              )}
            </tbody>
          </table>
        </div>

        {!error && nextCursor !== '' && (
          <div className="flex items-center justify-center pt-4">
            <button
              onClick={() => void load(nextCursor)}
              disabled={isLoading}
              className={secondaryButton}
            >
              {isLoading ? 'Loading...' : 'Show more playlists'}
            </button>
          </div>
        )}
      </div>

      {removed.length > 0 && (
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900">
              Removed on YouTube
            </h3>
            <p className="mt-1 text-sm text-gray-600">
              YouTube no longer has these playlists, so they are not shown on
              your site. Their videos stay imported. Unlink them to remove them
              from StoryKeep.
            </p>
          </div>
          <div className="overflow-x-auto shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
            <table className="min-w-full divide-y divide-gray-300">
              <thead className="bg-gray-50">
                <tr>
                  <th className={headClass}>Playlist</th>
                  <th className="relative px-3 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white">
                {removed.map((resource) => (
                  <tr key={resource.id} className="hover:bg-gray-50">
                    <td className="px-3 py-4">
                      <div className="flex items-center gap-3">
                        {renderThumbnail(resource.optionsPayload?.thumbnailUrl)}
                        <div
                          className="max-w-xs truncate font-bold text-gray-900"
                          title={resource.title}
                        >
                          {resource.title}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-4 text-right text-sm font-bold">
                      <button
                        onClick={() => onUnlinkPlaylist(resource)}
                        disabled={isBusy}
                        className={secondaryButton}
                        title="Remove this playlist from StoryKeep."
                      >
                        Unlink
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
