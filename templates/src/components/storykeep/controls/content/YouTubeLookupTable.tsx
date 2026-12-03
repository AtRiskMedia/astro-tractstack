import { useState, useRef, useEffect, type ChangeEvent } from 'react';
import { useStore } from '@nanostores/react';
import ChevronRightIcon from '@heroicons/react/24/outline/ChevronRightIcon';
import ChevronLeftIcon from '@heroicons/react/24/outline/ChevronLeftIcon';
import ArrowPathIcon from '@heroicons/react/24/outline/ArrowPathIcon';
import {
  youtubeData,
  youtubeStatus,
  fetchYouTubeVideos,
  type YouTubeLookupVideo,
} from '@/stores/youtube';
import { resolveYouTubeVideo } from '@/utils/api/youtubeConfig';
import { formatVideoLength } from '@/constants/bunnyVideo';
import {
  YOUTUBE_EMBEDDING_HINT,
  YOUTUBE_IMPORT_LATEST_COUNTS,
  YOUTUBE_LOOKUP_FILTERS,
  formatYouTubeDate,
  youtubeBadgeLabels,
} from '@/constants/youtubeVideo';
import type { ResourceConfig } from '@/types/tractstack';

interface YouTubeLookupTableProps {
  // Imported video resources by YouTube video id. "Imported" is computed from
  // this list, never from the (cached) lookup response.
  importedByVideoId: Map<string, ResourceConfig>;
  // What is in progress: a video id, 'import' for a bulk import, or null.
  busyKey: string | null;
  // Imports the videos; with openEditor the first one opens in the editor.
  onImport: (videoIds: string[], openEditor: boolean) => void;
  onImportLatest: (count: number) => void;
  onEdit: (resourceId: string) => void;
  onSync: (videoId: string) => void;
  onUnlink: (resource: ResourceConfig) => void;
}

const PAGE_SIZE = 50;

const secondaryButton =
  'rounded border border-gray-300 bg-white px-3 py-1 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50';
const primaryButton =
  'rounded bg-cyan-600 px-3 py-1 text-xs font-bold text-white shadow-sm hover:bg-cyan-500 disabled:opacity-50';

export default function YouTubeLookupTable({
  importedByVideoId,
  busyKey,
  onImport,
  onImportLatest,
  onEdit,
  onSync,
  onUnlink,
}: YouTubeLookupTableProps) {
  const data = useStore(youtubeData);
  const status = useStore(youtubeStatus);

  const [inputValue, setInputValue] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState('all');
  const [isDebouncing, setIsDebouncing] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [latestCount, setLatestCount] = useState(
    YOUTUBE_IMPORT_LATEST_COUNTS[0]
  );

  const [pasteValue, setPasteValue] = useState('');
  const [isResolving, setIsResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<YouTubeLookupVideo | null>(null);

  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    fetchYouTubeVideos('', 'all', 0);
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, []);

  // A selection only makes sense for the rows on screen.
  useEffect(() => {
    setSelected([]);
  }, [data.lastFetched]);

  // A video that has just been imported is no longer selectable.
  useEffect(() => {
    setSelected((current) =>
      current.filter((videoId) => !importedByVideoId.has(videoId))
    );
  }, [importedByVideoId]);

  const handleSearchChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    setIsDebouncing(true);

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    debounceTimer.current = setTimeout(() => {
      setIsDebouncing(false);
      const term = val.trim();
      setSearchTerm(term);
      fetchYouTubeVideos(term, filter, 0);
    }, 500);
  };

  const handleFilter = (next: string) => {
    setFilter(next);
    fetchYouTubeVideos(searchTerm, next, 0);
  };

  const handleRefresh = () => {
    fetchYouTubeVideos(searchTerm, filter, 0, true);
  };

  const handleResolve = async () => {
    const value = pasteValue.trim();
    if (!value) return;
    setIsResolving(true);
    setResolveError(null);
    setResolved(null);
    try {
      const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
      setResolved(await resolveYouTubeVideo(tenantId, value));
    } catch (error) {
      setResolveError(
        error instanceof Error ? error.message : 'Failed to find that video'
      );
    } finally {
      setIsResolving(false);
    }
  };

  const clearResolved = () => {
    setResolved(null);
    setResolveError(null);
    setPasteValue('');
  };

  const isLoading = status.isLoading || isDebouncing;
  const isBusy = busyKey !== null;

  const canSelect = (video: YouTubeLookupVideo) =>
    !importedByVideoId.has(video.videoId) && video.privacyStatus !== 'private';
  const selectable = data.videos.filter(canSelect);
  const allSelected =
    selectable.length > 0 && selected.length === selectable.length;

  const toggleSelected = (videoId: string) => {
    setSelected((current) =>
      current.includes(videoId)
        ? current.filter((id) => id !== videoId)
        : [...current, videoId]
    );
  };

  const toggleAll = () => {
    setSelected(allSelected ? [] : selectable.map((video) => video.videoId));
  };

  const firstShown = data.total === 0 ? 0 : data.cursor + 1;
  const lastShown = data.cursor + data.videos.length;

  const renderRow = (video: YouTubeLookupVideo, withCheckbox: boolean) => {
    const imported = importedByVideoId.get(video.videoId);
    const isPrivate = video.privacyStatus === 'private';
    const rowBusy = busyKey === video.videoId;
    const badges = youtubeBadgeLabels(video);
    // The list was read before an import made in this session.
    const isNew = video.isNew === true && !imported;

    return (
      <tr key={video.videoId} className="hover:bg-gray-50">
        <td className="px-3 py-4">
          {withCheckbox && canSelect(video) && (
            <input
              type="checkbox"
              checked={selected.includes(video.videoId)}
              onChange={() => toggleSelected(video.videoId)}
              aria-label={`Select ${video.title}`}
              className="h-4 w-4 cursor-pointer rounded border-gray-300 text-cyan-600 focus:ring-cyan-500"
            />
          )}
        </td>
        <td className="px-3 py-4">
          <div className="flex items-center gap-3">
            {video.thumbnailUrl ? (
              <img
                src={video.thumbnailUrl}
                alt=""
                loading="lazy"
                className="h-12 w-20 flex-shrink-0 rounded bg-gray-100 object-cover"
              />
            ) : (
              <div className="h-12 w-20 flex-shrink-0 rounded bg-gray-100" />
            )}
            <div className="min-w-0">
              <div
                className="max-w-xs truncate font-bold text-gray-900"
                title={video.title}
              >
                {video.title}
              </div>
              {(imported || isNew || badges.length > 0) && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {imported && (
                    <span className="inline-flex items-center rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-bold text-cyan-700 ring-1 ring-inset ring-cyan-200">
                      Imported ✓
                    </span>
                  )}
                  {isNew && (
                    <span className="inline-flex items-center rounded-full bg-green-50 px-2 py-0.5 text-xs font-bold text-green-800">
                      New
                    </span>
                  )}
                  {badges.map((label) => (
                    <span
                      key={label}
                      className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-700"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              )}
              {!video.embeddable && (
                <p className="mt-1 max-w-xs text-xs text-amber-800">
                  This video will not play on your site.{' '}
                  {YOUTUBE_EMBEDDING_HINT}
                </p>
              )}
            </div>
          </div>
        </td>
        <td className="whitespace-nowrap px-3 py-4 text-sm text-gray-500">
          {formatYouTubeDate(video.publishedAt)}
        </td>
        <td className="whitespace-nowrap px-3 py-4 text-sm text-gray-500">
          {video.liveStatus === 'none'
            ? formatVideoLength(video.durationSeconds)
            : '-'}
        </td>
        <td className="whitespace-nowrap px-3 py-4 text-right text-sm font-bold">
          {imported ? (
            <div className="flex justify-end gap-2">
              <button
                onClick={() => onEdit(imported.id)}
                disabled={isBusy}
                className={secondaryButton}
              >
                Edit
              </button>
              <button
                onClick={() => onSync(video.videoId)}
                disabled={isBusy}
                className={secondaryButton}
                title="Fetch this video again from YouTube and update its resource"
              >
                {rowBusy ? 'Working...' : 'Re-sync'}
              </button>
              <button
                onClick={() => onUnlink(imported)}
                disabled={isBusy}
                className={secondaryButton}
                title="Remove this video from StoryKeep. Nothing changes on YouTube."
              >
                Unlink
              </button>
            </div>
          ) : (
            <button
              onClick={() => onImport([video.videoId], true)}
              disabled={isBusy || isPrivate}
              className={primaryButton}
              title={
                isPrivate
                  ? 'Private videos cannot be imported: they do not play for site visitors'
                  : 'Import this video as a resource'
              }
            >
              {rowBusy ? 'Importing...' : 'Import'}
            </button>
          )}
        </td>
      </tr>
    );
  };

  const tableHead = (withCheckbox: boolean) => (
    <thead className="bg-gray-50">
      <tr>
        <th className="px-3 py-3">
          {withCheckbox && selectable.length > 0 && (
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              aria-label="Select every video on this page that is not imported"
              className="h-4 w-4 cursor-pointer rounded border-gray-300 text-cyan-600 focus:ring-cyan-500"
            />
          )}
        </th>
        <th className="px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
          Video
        </th>
        <th className="px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
          Published
        </th>
        <th className="px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
          Length
        </th>
        <th className="relative px-3 py-3">
          <span className="sr-only">Actions</span>
        </th>
      </tr>
    </thead>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <input
              type="text"
              placeholder="Paste the URL or ID of one of your videos..."
              value={pasteValue}
              onChange={(e) => setPasteValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleResolve();
              }}
              className="w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-cyan-700 focus:ring-cyan-700"
            />
          </div>
          <button
            onClick={() => void handleResolve()}
            disabled={isResolving || pasteValue.trim() === ''}
            className="inline-flex items-center rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
          >
            {isResolving ? 'Finding...' : 'Find video'}
          </button>
        </div>
        {resolveError && (
          <p className="text-sm font-bold text-red-600">{resolveError}</p>
        )}
      </div>

      {resolved && (
        <div className="space-y-2">
          <div className="overflow-x-auto shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
            <table className="min-w-full divide-y divide-gray-300">
              {tableHead(false)}
              <tbody className="divide-y divide-gray-200 bg-white">
                {renderRow(resolved, false)}
              </tbody>
            </table>
          </div>
          <button
            onClick={clearResolved}
            className="text-sm font-bold text-gray-600 hover:text-gray-800"
          >
            Clear
          </button>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <input
              type="text"
              placeholder="Filter by title..."
              value={inputValue}
              onChange={handleSearchChange}
              className="w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-cyan-700 focus:ring-cyan-700"
            />
          </div>
          <button
            onClick={handleRefresh}
            disabled={isLoading}
            className="inline-flex items-center rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
            title="Read the channel's uploads from YouTube again"
          >
            <ArrowPathIcon
              className={`mr-1.5 h-5 w-5 ${isLoading ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        </div>
        <p className="text-xs text-gray-500">
          Your channel's uploads, newest first. The list is kept for up to ten
          minutes; Refresh reads it from YouTube again.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {YOUTUBE_LOOKUP_FILTERS.map((option) => (
          <button
            key={option.id}
            onClick={() => handleFilter(option.id)}
            className={
              filter === option.id
                ? 'rounded-full bg-cyan-600 px-3 py-1 text-xs font-bold text-white'
                : 'rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-700 hover:bg-gray-200'
            }
          >
            {option.name}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => onImport(selected, false)}
          disabled={isBusy || selected.length === 0}
          className={primaryButton}
        >
          {busyKey === 'import'
            ? 'Importing...'
            : `Import selected (${selected.length})`}
        </button>
        <span className="flex items-center gap-2 text-sm text-gray-600">
          <button
            onClick={() => onImportLatest(latestCount)}
            disabled={isBusy || data.uploads === 0}
            className={secondaryButton}
          >
            Import latest
          </button>
          <select
            value={latestCount}
            onChange={(e) => setLatestCount(Number(e.target.value))}
            aria-label="How many of the latest uploads to import"
            className="rounded-md border border-gray-300 px-2 py-1 text-sm"
          >
            {YOUTUBE_IMPORT_LATEST_COUNTS.map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
          uploads
        </span>
      </div>

      <div className="overflow-x-auto shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
        <table className="min-w-full divide-y divide-gray-300">
          {tableHead(true)}
          <tbody className="divide-y divide-gray-200 bg-white">
            {status.error ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center">
                  <div className="font-bold text-red-600">{status.error}</div>
                </td>
              </tr>
            ) : isLoading ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center">
                  <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-cyan-600"></div>
                  <p className="mt-2 text-sm text-gray-500">
                    Loading videos from YouTube...
                  </p>
                </td>
              </tr>
            ) : data.videos.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-6 py-12 text-center text-gray-500"
                >
                  {searchTerm || filter !== 'all'
                    ? 'No videos match.'
                    : 'This channel has no uploads yet.'}
                </td>
              </tr>
            ) : (
              data.videos.map((video) => renderRow(video, true))
            )}
          </tbody>
        </table>
      </div>

      {!isLoading && !status.error && data.total > 0 && (
        <div className="flex items-center justify-center space-x-4 pt-4">
          <button
            onClick={() =>
              fetchYouTubeVideos(
                searchTerm,
                filter,
                Math.max(0, data.cursor - PAGE_SIZE)
              )
            }
            disabled={data.cursor <= 0}
            className="flex items-center gap-1 rounded px-3 py-2 text-sm font-bold text-gray-700 transition-colors hover:text-cyan-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeftIcon className="h-4 w-4" />
            Previous
          </button>

          <span className="text-sm text-gray-500">
            {firstShown}–{lastShown} of {data.total}
          </span>

          <button
            onClick={() =>
              fetchYouTubeVideos(searchTerm, filter, Number(data.nextCursor))
            }
            disabled={data.nextCursor === ''}
            className="flex items-center gap-1 rounded px-3 py-2 text-sm font-bold text-gray-700 transition-colors hover:text-cyan-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
            <ChevronRightIcon className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
