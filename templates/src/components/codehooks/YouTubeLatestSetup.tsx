import { useEffect, useMemo, useRef, useState } from 'react';
import { getCtx } from '@/stores/nodes';
import { cloneDeep } from '@/utils/helpers';
import BooleanParam from '@/components/fields/BooleanParam';
import { useImportedYouTubeVideos } from '@/hooks/useImportedYouTubeVideos';
import {
  YOUTUBE_LATEST_HOOK,
  YOUTUBE_LATEST_LAYOUTS,
  YOUTUBE_LATEST_LIMITS,
  buildYouTubeLatestOptions,
  parseYouTubeLatestOptions,
  selectYouTubeLatestVideos,
  type YouTubeLatestLayout,
  type YouTubeLatestOptions,
} from '@/utils/youtubeViews';
import type { PaneNode } from '@/types/compositorTypes';

interface YouTubeLatestSetupProps {
  params: Record<string, unknown> | null;
  nodeId: string;
}

const selectClass =
  'mt-1 block w-full rounded-md border-gray-300 py-2 pl-3 pr-10 text-base focus:border-cyan-600 focus:outline-none focus:ring-cyan-600 md:text-sm';
const labelClass = 'block text-sm font-bold text-gray-700';

const YouTubeLatestSetup = ({ params, nodeId }: YouTubeLatestSetupProps) => {
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [options, setOptions] = useState<YouTubeLatestOptions>(() =>
    parseYouTubeLatestOptions(params)
  );
  const isInitialMount = useRef(true);
  const { videos, loaded, error } = useImportedYouTubeVideos(true);

  const shown = useMemo(
    () => selectYouTubeLatestVideos(videos, options),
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
      codeHookTarget: YOUTUBE_LATEST_HOOK,
      codeHookPayload: { options: buildYouTubeLatestOptions(options) },
    };
    ctx.modifyNodes([updatedNode]);
  }, [options]);

  const update = (changes: Partial<YouTubeLatestOptions>) =>
    setOptions((current) => ({ ...current, ...changes }));

  const summary = !loaded
    ? 'Loading imported videos...'
    : error
      ? `Could not load the imported videos: ${error}`
      : videos.length === 0
        ? 'No YouTube videos have been imported yet. Import videos in the YouTube area of StoryKeep.'
        : shown.length === 0
          ? 'No imported video matches these settings, so this pane shows nothing.'
          : `Showing the newest ${shown.length} of ${videos.length} imported video${videos.length === 1 ? '' : 's'}`;

  if (!isPanelOpen) {
    return (
      <div className="flex min-h-48 w-full flex-col items-center justify-center space-y-6 rounded-lg bg-slate-50 p-6">
        <button
          onClick={() => setIsPanelOpen(true)}
          className="rounded-lg bg-cyan-600 px-6 py-3 font-bold text-white shadow-md transition-colors hover:bg-cyan-700"
        >
          Edit YouTube Latest Videos
        </button>
        <div className="mt-3 text-center text-sm text-gray-600">{summary}</div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 bg-slate-50 p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-900">
          Configure YouTube Latest Videos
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
          <p className="mt-1 text-sm text-gray-500">
            This pane always shows the newest imported videos, so a video
            imported later appears here by itself.
          </p>
        </div>
        <div className="space-y-4 pt-4">
          <div>
            <label htmlFor={`yt-latest-limit-${nodeId}`} className={labelClass}>
              How many videos
            </label>
            <select
              id={`yt-latest-limit-${nodeId}`}
              className={selectClass}
              value={options.limit}
              onChange={(e) => update({ limit: parseInt(e.target.value) })}
            >
              {/* A stored number that is not in the list stays selectable. */}
              {!YOUTUBE_LATEST_LIMITS.includes(options.limit) && (
                <option value={options.limit}>{options.limit}</option>
              )}
              {YOUTUBE_LATEST_LIMITS.map((limit) => (
                <option key={limit} value={limit}>
                  {limit}
                </option>
              ))}
            </select>
          </div>
          <BooleanParam
            label="Leave out Shorts"
            value={options.excludeShorts}
            onChange={(checked) => update({ excludeShorts: checked })}
          />
          <div>
            <label
              htmlFor={`yt-latest-layout-${nodeId}`}
              className={labelClass}
            >
              Layout
            </label>
            <select
              id={`yt-latest-layout-${nodeId}`}
              className={selectClass}
              value={options.layout}
              onChange={(e) =>
                update({ layout: e.target.value as YouTubeLatestLayout })
              }
            >
              {YOUTUBE_LATEST_LAYOUTS.map((layout) => (
                <option key={layout.id} value={layout.id}>
                  {layout.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};

export default YouTubeLatestSetup;
