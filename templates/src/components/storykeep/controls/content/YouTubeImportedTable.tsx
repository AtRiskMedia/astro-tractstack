import ArrowPathIcon from '@heroicons/react/24/outline/ArrowPathIcon';
import { formatVideoLength } from '@/constants/bunnyVideo';
import {
  formatYouTubeDate,
  youtubeBadgeLabels,
} from '@/constants/youtubeVideo';
import type { ResourceConfig } from '@/types/tractstack';

interface YouTubeImportedTableProps {
  videos: ResourceConfig[];
  isLoading: boolean;
  error: string | null;
  // What is in progress: a video id, 'reconcile', or null.
  busyKey: string | null;
  onEdit: (resourceId: string) => void;
  onSync: (videoId: string) => void;
  onUnlink: (resource: ResourceConfig) => void;
  onReconcile: () => void;
}

const secondaryButton =
  'rounded border border-gray-300 bg-white px-3 py-1 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50';

export default function YouTubeImportedTable({
  videos,
  isLoading,
  error,
  busyKey,
  onEdit,
  onSync,
  onUnlink,
  onReconcile,
}: YouTubeImportedTableProps) {
  const isBusy = busyKey !== null;

  const removed = videos.filter(
    (video) => video.optionsPayload?.removedOnYouTube === true
  );
  const current = videos.filter((video) => !removed.includes(video));

  // withSync is off for a video YouTube no longer has: there is nothing to fetch.
  const renderTable = (rows: ResourceConfig[], withSync: boolean) => (
    <div className="overflow-x-auto shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
      <table className="min-w-full divide-y divide-gray-300">
        <thead className="bg-gray-50">
          <tr>
            <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              Video
            </th>
            <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              Published
            </th>
            <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
              Length
            </th>
            <th className="relative px-6 py-3">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200 bg-white">
          {rows.map((video) => {
            const payload = video.optionsPayload || {};
            const videoId =
              typeof payload.videoId === 'string' ? payload.videoId : '';
            const badges = youtubeBadgeLabels(payload);
            if (payload.featured === true) badges.push('Featured');
            const group =
              typeof payload.group === 'string' ? payload.group : '';
            const rowBusy = busyKey === videoId;

            return (
              <tr key={video.id} className="hover:bg-gray-50">
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    {typeof payload.thumbnailUrl === 'string' &&
                    payload.thumbnailUrl ? (
                      <img
                        src={payload.thumbnailUrl}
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
                      {(badges.length > 0 || group) && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {badges.map((label) => (
                            <span
                              key={label}
                              className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-700"
                            >
                              {label}
                            </span>
                          ))}
                          {group && (
                            <span className="inline-flex items-center rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-bold text-cyan-700 ring-1 ring-inset ring-cyan-200">
                              {group}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
                  {formatYouTubeDate(payload.publishedAt)}
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
                  {payload.liveStatus === 'live' ||
                  payload.liveStatus === 'upcoming'
                    ? '-'
                    : formatVideoLength(payload.durationSeconds)}
                </td>
                <td className="whitespace-nowrap px-6 py-4 text-right text-sm font-bold">
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => onEdit(video.id)}
                      disabled={isBusy}
                      className={secondaryButton}
                    >
                      Edit
                    </button>
                    {withSync && videoId && (
                      <button
                        onClick={() => onSync(videoId)}
                        disabled={isBusy}
                        className={secondaryButton}
                        title="Fetch this video again from YouTube and update its resource"
                      >
                        {rowBusy ? 'Working...' : 'Re-sync'}
                      </button>
                    )}
                    <button
                      onClick={() => onUnlink(video)}
                      disabled={isBusy}
                      className={secondaryButton}
                      title="Remove this video from StoryKeep. Nothing changes on YouTube."
                    >
                      Unlink
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  if (error) {
    return (
      <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (isLoading && videos.length === 0) {
    return (
      <div className="px-6 py-12 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-cyan-600"></div>
        <p className="mt-2 text-sm text-gray-500">Loading imported videos...</p>
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="rounded-lg border-2 border-dashed border-gray-300 px-6 py-12 text-center text-gray-500">
        No videos imported yet. Import them from the Videos tab.
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-gray-600">
            {current.length} imported{' '}
            {current.length === 1 ? 'video' : 'videos'}.
          </p>
          <button
            onClick={onReconcile}
            disabled={isBusy}
            className="inline-flex items-center rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
            title="Update every imported video from YouTube now"
          >
            <ArrowPathIcon
              className={`mr-1.5 h-5 w-5 ${busyKey === 'reconcile' ? 'animate-spin' : ''}`}
            />
            Reconcile now
          </button>
        </div>
        {current.length > 0 && renderTable(current, true)}
      </div>

      {removed.length > 0 && (
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900">
              Removed on YouTube
            </h3>
            <p className="mt-1 text-sm text-gray-600">
              YouTube no longer has these videos, so they will not play on your
              site. Unlink them to remove them from StoryKeep.
            </p>
          </div>
          {renderTable(removed, false)}
        </div>
      )}
    </div>
  );
}
