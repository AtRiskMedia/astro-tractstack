import { formatVideoLength } from '@/constants/bunnyVideo';
import {
  YOUTUBE_EMBEDDING_HINT,
  formatYouTubeDate,
  youtubeBadgeLabels,
} from '@/constants/youtubeVideo';
import type { YouTubeLookupVideo } from '@/stores/youtube';
import type { ResourceConfig } from '@/types/tractstack';

// The table head and the row of a YouTube video as the lookup lists show it:
// the channel's uploads in the Videos tab and a playlist's videos in the
// Playlists tab.

export const youtubeLookupSecondaryButton =
  'rounded border border-gray-300 bg-white px-3 py-1 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50';
export const youtubeLookupPrimaryButton =
  'rounded bg-cyan-600 px-3 py-1 text-xs font-bold text-white shadow-sm hover:bg-cyan-500 disabled:opacity-50';

interface YouTubeLookupHeadProps {
  // The "select every row" checkbox; left out when no row can be selected.
  selectAll?: { checked: boolean; onToggle: () => void };
}

export function YouTubeLookupHead({ selectAll }: YouTubeLookupHeadProps) {
  return (
    <thead className="bg-gray-50">
      <tr>
        <th className="px-3 py-3">
          {selectAll && (
            <input
              type="checkbox"
              checked={selectAll.checked}
              onChange={selectAll.onToggle}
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
}

interface YouTubeLookupRowProps {
  video: YouTubeLookupVideo;
  // The video's resource when it is imported. "Imported" is taken from this,
  // never from the (cached) lookup response.
  imported: ResourceConfig | undefined;
  // What is in progress: a video id, another key, or null.
  busyKey: string | null;
  // The row's checkbox; left out when the row cannot be selected.
  selection?: { checked: boolean; onToggle: () => void };
  // Imports the videos; with openEditor the first one opens in the editor.
  onImport: (videoIds: string[], openEditor: boolean) => void;
  onEdit: (resourceId: string) => void;
  onSync: (videoId: string) => void;
  onUnlink: (resource: ResourceConfig) => void;
}

export function YouTubeLookupRow({
  video,
  imported,
  busyKey,
  selection,
  onImport,
  onEdit,
  onSync,
  onUnlink,
}: YouTubeLookupRowProps) {
  const isPrivate = video.privacyStatus === 'private';
  const isOtherChannel = video.otherChannel === true;
  const isBusy = busyKey !== null;
  const rowBusy = busyKey === video.videoId;
  const badges = youtubeBadgeLabels(video);
  // The list was read before an import made in this session.
  const isNew = video.isNew === true && !imported;

  return (
    <tr className="hover:bg-gray-50">
      <td className="px-3 py-4">
        {selection && (
          <input
            type="checkbox"
            checked={selection.checked}
            onChange={selection.onToggle}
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
            {isOtherChannel && (
              <p className="mt-1 max-w-xs text-xs text-amber-800">
                This video belongs to another channel, so it cannot be imported.
              </p>
            )}
            {!video.embeddable && (
              <p className="mt-1 max-w-xs text-xs text-amber-800">
                This video will not play on your site. {YOUTUBE_EMBEDDING_HINT}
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
              className={youtubeLookupSecondaryButton}
            >
              Edit
            </button>
            <button
              onClick={() => onSync(video.videoId)}
              disabled={isBusy}
              className={youtubeLookupSecondaryButton}
              title="Fetch this video again from YouTube and update its resource"
            >
              {rowBusy ? 'Working...' : 'Re-sync'}
            </button>
            <button
              onClick={() => onUnlink(imported)}
              disabled={isBusy}
              className={youtubeLookupSecondaryButton}
              title="Remove this video from StoryKeep. Nothing changes on YouTube."
            >
              Unlink
            </button>
          </div>
        ) : (
          <button
            onClick={() => onImport([video.videoId], true)}
            disabled={isBusy || isPrivate || isOtherChannel}
            className={youtubeLookupPrimaryButton}
            title={
              isOtherChannel
                ? 'Only videos of your own channel can be imported'
                : isPrivate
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
}
