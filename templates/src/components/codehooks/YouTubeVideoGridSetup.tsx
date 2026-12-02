import { useEffect, useMemo, useRef, useState } from 'react';
import { getCtx } from '@/stores/nodes';
import { cloneDeep } from '@/utils/helpers';
import BooleanParam from '@/components/fields/BooleanParam';
import { useImportedYouTubeVideos } from '@/hooks/useImportedYouTubeVideos';
import { formatVideoLength } from '@/constants/bunnyVideo';
import { formatYouTubeDate } from '@/constants/youtubeVideo';
import {
  YOUTUBE_GRID_COLUMNS,
  YOUTUBE_GRID_LIMITS,
  YOUTUBE_GRID_PLAY_MODES,
  YOUTUBE_GRID_SORTS,
  YOUTUBE_VIDEO_GRID_HOOK,
  buildYouTubeGridOptions,
  parseYouTubeGridOptions,
  selectYouTubeGridVideos,
  type YouTubeGridOptions,
  type YouTubeGridPlayMode,
  type YouTubeGridSort,
} from '@/utils/youtubeViews';
import type { PaneNode } from '@/types/compositorTypes';

interface YouTubeVideoGridSetupProps {
  params: Record<string, unknown> | null;
  nodeId: string;
}

const selectClass =
  'mt-1 block w-full rounded-md border-gray-300 py-2 pl-3 pr-10 text-base focus:border-cyan-600 focus:outline-none focus:ring-cyan-600 md:text-sm';
const labelClass = 'block text-sm font-bold text-gray-700';

const YouTubeVideoGridSetup = ({
  params,
  nodeId,
}: YouTubeVideoGridSetupProps) => {
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [options, setOptions] = useState<YouTubeGridOptions>(() =>
    parseYouTubeGridOptions(params)
  );
  // Choosing the videos one by one instead of by group. Not stored: a grid
  // with chosen videos opens with it on.
  const [handPicked, setHandPicked] = useState(options.slugs.length > 0);
  const isInitialMount = useRef(true);
  const { videos, loaded, error } = useImportedYouTubeVideos(true);

  const groups = useMemo(
    () =>
      Array.from(
        new Set(videos.map((video) => video.group).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [videos]
  );
  const shown = useMemo(
    () => selectYouTubeGridVideos(videos, options),
    [videos, options]
  );

  // Every change is written to the pane at once, so nothing is lost when the
  // page is saved straight after.
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    if (!nodeId) return;
    const ctx = getCtx();
    const paneNode = cloneDeep(ctx.allNodes.get().get(nodeId)) as PaneNode;
    if (!paneNode) return;
    const updatedNode: PaneNode = {
      ...paneNode,
      codeHookTarget: YOUTUBE_VIDEO_GRID_HOOK,
      codeHookPayload: { options: buildYouTubeGridOptions(options) },
    };
    ctx.modifyNodes([updatedNode]);
  }, [options]);

  const update = (changes: Partial<YouTubeGridOptions>) =>
    setOptions((current) => ({ ...current, ...changes }));

  // Switching to hand-picking starts from the videos the grid shows now;
  // switching back drops the choice.
  const handleHandPickedChange = (checked: boolean) => {
    setHandPicked(checked);
    if (checked) {
      update({
        group: '',
        slugs: selectYouTubeGridVideos(videos, { ...options, limit: 0 }).map(
          (video) => video.slug
        ),
      });
    } else {
      update({ slugs: [] });
    }
  };

  const toggleSlug = (slug: string) =>
    update({
      slugs: options.slugs.includes(slug)
        ? options.slugs.filter((candidate) => candidate !== slug)
        : [...options.slugs, slug],
    });

  const summary = !loaded
    ? 'Loading imported videos...'
    : error
      ? `Could not load the imported videos: ${error}`
      : videos.length === 0
        ? 'No YouTube videos have been imported yet. Import videos in the YouTube area of StoryKeep.'
        : shown.length === 0
          ? 'No imported video matches these settings, so this pane shows nothing.'
          : `Showing ${shown.length} of ${videos.length} imported video${videos.length === 1 ? '' : 's'}`;

  if (!isPanelOpen) {
    return (
      <div className="flex min-h-48 w-full flex-col items-center justify-center space-y-6 rounded-lg bg-slate-50 p-6">
        <button
          onClick={() => setIsPanelOpen(true)}
          className="rounded-lg bg-cyan-600 px-6 py-3 font-bold text-white shadow-md transition-colors hover:bg-cyan-700"
        >
          Edit YouTube Video Grid
        </button>
        <div className="mt-3 text-center text-sm text-gray-600">{summary}</div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 bg-slate-50 p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-900">
          Configure YouTube Video Grid
        </h2>
        <button
          onClick={() => setIsPanelOpen(false)}
          className="rounded bg-gray-200 px-4 py-2 font-bold text-gray-800 transition-colors hover:bg-gray-300"
        >
          Close
        </button>
      </div>

      <div className="rounded-lg bg-white p-4 shadow">
        <div className="border-b border-gray-200 pb-4">
          <h3 className="text-lg font-bold text-gray-900">Videos</h3>
          <p className="mt-1 text-sm text-gray-500">{summary}</p>
        </div>
        {loaded && videos.length > 0 && (
          <div className="space-y-4 pt-4">
            <BooleanParam
              label="Choose the videos one by one"
              value={handPicked}
              onChange={handleHandPickedChange}
            />
            {handPicked ? (
              <div>
                {options.slugs.length === 0 && (
                  <p className="mb-2 text-xs text-gray-500">
                    No video is chosen, so the grid shows every imported video.
                  </p>
                )}
                <div className="max-h-96 divide-y divide-gray-200 overflow-y-auto rounded-md border border-gray-200">
                  {videos.map((video) => (
                    <label
                      key={video.id}
                      className="flex cursor-pointer items-center gap-3 p-2"
                    >
                      <input
                        type="checkbox"
                        checked={options.slugs.includes(video.slug)}
                        onChange={() => toggleSlug(video.slug)}
                        className="h-4 w-4 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
                      />
                      {video.thumbnailUrl && (
                        <img
                          src={video.thumbnailUrl}
                          alt=""
                          className="h-12 w-20 flex-shrink-0 rounded object-cover"
                        />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-gray-900">
                          {video.title}
                        </span>
                        <span className="block text-xs text-gray-500">
                          {formatYouTubeDate(video.publishedAt)} ·{' '}
                          {formatVideoLength(video.durationSeconds)}
                          {video.isShort ? ' · Short' : ''}
                          {video.group ? ` · ${video.group}` : ''}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor={`yt-grid-group-${nodeId}`}
                  className={labelClass}
                >
                  Group
                </label>
                <select
                  id={`yt-grid-group-${nodeId}`}
                  className={selectClass}
                  value={options.group}
                  onChange={(e) => update({ group: e.target.value })}
                >
                  <option value="">Every imported video</option>
                  {/* A stored group no video has any more stays selectable. */}
                  {options.group && !groups.includes(options.group) && (
                    <option value={options.group}>
                      {options.group} (no videos)
                    </option>
                  )}
                  {groups.map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-gray-500">
                  A video's group is set on the video, in the YouTube area of
                  StoryKeep.
                </p>
              </div>
            )}
            <BooleanParam
              label="Leave out Shorts"
              value={options.excludeShorts}
              onChange={(checked) => update({ excludeShorts: checked })}
            />
          </div>
        )}
      </div>

      <div className="rounded-lg bg-white p-4 shadow">
        <div className="border-b border-gray-200 pb-4">
          <h3 className="text-lg font-bold text-gray-900">Layout</h3>
        </div>
        <div className="space-y-4 pt-4">
          <div>
            <label htmlFor={`yt-grid-sort-${nodeId}`} className={labelClass}>
              Order
            </label>
            <select
              id={`yt-grid-sort-${nodeId}`}
              className={selectClass}
              value={options.sort}
              onChange={(e) =>
                update({ sort: e.target.value as YouTubeGridSort })
              }
            >
              {YOUTUBE_GRID_SORTS.map((sort) => (
                <option key={sort.id} value={sort.id}>
                  {sort.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`yt-grid-limit-${nodeId}`} className={labelClass}>
              How many videos
            </label>
            <select
              id={`yt-grid-limit-${nodeId}`}
              className={selectClass}
              value={options.limit}
              onChange={(e) => update({ limit: parseInt(e.target.value) })}
            >
              {/* A stored number that is not in the list stays selectable. */}
              {!YOUTUBE_GRID_LIMITS.includes(options.limit) && (
                <option value={options.limit}>{options.limit}</option>
              )}
              {YOUTUBE_GRID_LIMITS.map((limit) => (
                <option key={limit} value={limit}>
                  {limit === 0 ? 'All' : limit}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`yt-grid-columns-${nodeId}`} className={labelClass}>
              Columns
            </label>
            <select
              id={`yt-grid-columns-${nodeId}`}
              className={selectClass}
              value={options.columns}
              onChange={(e) => update({ columns: parseInt(e.target.value) })}
            >
              {YOUTUBE_GRID_COLUMNS.map((columns) => (
                <option key={columns} value={columns}>
                  Up to {columns}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-gray-500">
              Narrow screens show fewer columns: YouTube does not allow a player
              narrower than 200 pixels.
            </p>
          </div>
          <div>
            <label htmlFor={`yt-grid-play-${nodeId}`} className={labelClass}>
              A video plays
            </label>
            <select
              id={`yt-grid-play-${nodeId}`}
              className={selectClass}
              value={options.playMode}
              onChange={(e) =>
                update({ playMode: e.target.value as YouTubeGridPlayMode })
              }
            >
              {YOUTUBE_GRID_PLAY_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};

export default YouTubeVideoGridSetup;
