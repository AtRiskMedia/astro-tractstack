import { useEffect, useMemo, useRef, useState } from 'react';
import { Combobox } from '@ark-ui/react';
import { createListCollection } from '@ark-ui/react/collection';
import CheckIcon from '@heroicons/react/20/solid/CheckIcon';
import ChevronUpDownIcon from '@heroicons/react/20/solid/ChevronUpDownIcon';
import { getCtx } from '@/stores/nodes';
import { cloneDeep } from '@/utils/helpers';
import BooleanParam from '@/components/fields/BooleanParam';
import { useImportedYouTubeVideos } from '@/hooks/useImportedYouTubeVideos';
import { formatVideoLength } from '@/constants/bunnyVideo';
import { formatYouTubeDate } from '@/constants/youtubeVideo';
import {
  YOUTUBE_SINGLE_HOOK,
  buildYouTubeSingleOptions,
  parseYouTubeSingleOptions,
  type YouTubeSingleOptions,
} from '@/utils/youtubeViews';
import type { PaneNode } from '@/types/compositorTypes';

interface YouTubeSingleSetupProps {
  params: Record<string, unknown> | null;
  nodeId: string;
}

const comboboxItemStyles = `
  .yt-single-item .yt-single-indicator { display: none; }
  .yt-single-item[data-state="checked"] .yt-single-indicator { display: flex; }
  .yt-single-item[data-highlighted] { background-color: #0891b2; color: #fff; }
  .yt-single-item[data-highlighted] .yt-single-indicator { color: #fff; }
  .yt-single-item[data-highlighted] .yt-single-detail { color: #fff; }
`;

const YouTubeSingleSetup = ({ params, nodeId }: YouTubeSingleSetupProps) => {
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [options, setOptions] = useState<YouTubeSingleOptions>(() =>
    parseYouTubeSingleOptions(params)
  );
  const [query, setQuery] = useState('');
  // The start time as typed; it is applied when the field is left.
  const [startDraft, setStartDraft] = useState(
    options.startSeconds === null ? '' : String(options.startSeconds)
  );
  const isInitialMount = useRef(true);
  const { videos, loaded, error } = useImportedYouTubeVideos(true);

  const selectedVideo = useMemo(
    () => videos.find((video) => video.slug === options.slug),
    [videos, options.slug]
  );

  const collection = useMemo(() => {
    const filtered =
      query === ''
        ? videos
        : videos.filter((video) =>
            video.title.toLowerCase().includes(query.toLowerCase())
          );
    return createListCollection({
      items: filtered,
      itemToValue: (item) => item.slug,
      itemToString: (item) => item.title,
    });
  }, [videos, query]);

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
      codeHookTarget: YOUTUBE_SINGLE_HOOK,
      codeHookPayload: { options: buildYouTubeSingleOptions(options) },
    };
    ctx.modifyNodes([updatedNode]);
  }, [options]);

  const update = (changes: Partial<YouTubeSingleOptions>) =>
    setOptions((current) => ({ ...current, ...changes }));

  const commitStart = () => {
    const trimmed = startDraft.trim();
    const seconds = Math.floor(Number(trimmed));
    if (trimmed === '' || !Number.isFinite(seconds) || seconds < 0) {
      setStartDraft('');
      if (options.startSeconds !== null) update({ startSeconds: null });
      return;
    }
    setStartDraft(String(seconds));
    if (options.startSeconds !== seconds) update({ startSeconds: seconds });
  };

  const summary = !loaded
    ? 'Loading imported videos...'
    : error
      ? `Could not load the imported videos: ${error}`
      : videos.length === 0
        ? 'No YouTube videos have been imported yet. Import videos in the YouTube area of StoryKeep.'
        : selectedVideo
          ? `Showing: ${selectedVideo.title}`
          : options.slug
            ? 'The chosen video is no longer available, so this pane shows nothing. Choose another video.'
            : 'No video is chosen yet, so this pane shows nothing.';

  if (!isPanelOpen) {
    return (
      <div className="flex min-h-48 w-full flex-col items-center justify-center space-y-6 rounded-lg bg-slate-50 p-6">
        <button
          onClick={() => setIsPanelOpen(true)}
          className="rounded-lg bg-cyan-600 px-6 py-3 font-bold text-white shadow-md transition-colors hover:bg-cyan-700"
        >
          {selectedVideo ? 'Edit YouTube Video' : 'Choose a YouTube Video'}
        </button>
        <div className="mt-3 text-center text-sm text-gray-600">{summary}</div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 bg-slate-50 p-6">
      <style>{comboboxItemStyles}</style>
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-900">
          Configure YouTube Video
        </h2>
        <button
          onClick={() => setIsPanelOpen(false)}
          className="rounded bg-gray-200 px-4 py-2 font-bold text-gray-800 transition-colors hover:bg-gray-300"
        >
          Close
        </button>
      </div>

      <div className="rounded-lg bg-white p-4 shadow">
        <label className="block text-sm font-bold text-gray-700">Video</label>
        <p className="mt-1 text-sm text-gray-500">{summary}</p>
        {loaded && videos.length > 0 && (
          <Combobox.Root
            collection={collection}
            value={selectedVideo ? [selectedVideo.slug] : []}
            onValueChange={(details) => {
              const slug = details.value[0] || '';
              if (slug && slug !== options.slug) update({ slug });
            }}
            onInputValueChange={(details) => setQuery(details.inputValue)}
            onOpenChange={(details) => {
              if (details.open) setQuery('');
            }}
            className="mt-2"
          >
            <div className="relative">
              <Combobox.Input
                className="w-full rounded-md border border-gray-300 py-2 pl-3 pr-10 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                placeholder="Search the imported videos..."
                autoComplete="off"
              />
              <Combobox.Trigger className="absolute inset-y-0 right-0 flex items-center pr-2">
                <ChevronUpDownIcon
                  className="h-5 w-5 text-gray-400"
                  aria-hidden="true"
                />
              </Combobox.Trigger>
            </div>
            <Combobox.Content className="absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-md bg-white py-1 text-base shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none md:text-sm">
              {collection.items.length === 0 ? (
                <div className="px-4 py-2 text-sm italic text-gray-500">
                  No videos found matching your search.
                </div>
              ) : (
                collection.items.map((item) => (
                  <Combobox.Item
                    key={item.slug}
                    item={item}
                    className="yt-single-item relative cursor-pointer select-none py-2 pl-10 pr-4 text-gray-900"
                  >
                    <Combobox.ItemText>
                      <span className="block truncate">{item.title}</span>
                      <span className="yt-single-detail block text-xs text-gray-500">
                        {formatYouTubeDate(item.publishedAt)} ·{' '}
                        {formatVideoLength(item.durationSeconds)}
                        {item.isShort ? ' · Short' : ''}
                      </span>
                    </Combobox.ItemText>
                    <span className="yt-single-indicator absolute inset-y-0 left-0 flex items-center pl-3 text-cyan-600">
                      <CheckIcon className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </Combobox.Item>
                ))
              )}
            </Combobox.Content>
          </Combobox.Root>
        )}
        {selectedVideo?.thumbnailUrl && (
          <img
            src={selectedVideo.thumbnailUrl}
            alt={selectedVideo.title}
            className="mt-4 w-full max-w-xs rounded-lg shadow"
          />
        )}
      </div>

      <div className="rounded-lg bg-white p-4 shadow">
        <div className="border-b border-gray-200 pb-4">
          <h3 className="text-lg font-bold text-gray-900">Display Settings</h3>
        </div>
        <div className="space-y-4 pt-4">
          <BooleanParam
            label="Show the video's description"
            value={options.showDescription}
            onChange={(checked) => update({ showDescription: checked })}
          />
          <div>
            <label
              htmlFor={`yt-single-start-${nodeId}`}
              className="block text-sm font-bold text-gray-700"
            >
              Start at (seconds)
            </label>
            <input
              type="number"
              min="0"
              id={`yt-single-start-${nodeId}`}
              className="mt-1 block w-full rounded-md border-gray-300 px-3 py-2 shadow-sm focus:border-cyan-600 focus:ring-cyan-600 md:text-sm"
              value={startDraft}
              onChange={(e) => setStartDraft(e.target.value)}
              onBlur={commitStart}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              placeholder="Leave empty to use the video's own start time"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default YouTubeSingleSetup;
