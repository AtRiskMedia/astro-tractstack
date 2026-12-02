import { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { Combobox } from '@ark-ui/react';
import { createListCollection } from '@ark-ui/react/collection';
import { Portal } from '@ark-ui/react/portal';
import CheckIcon from '@heroicons/react/24/outline/CheckIcon';
import ChevronUpDownIcon from '@heroicons/react/24/outline/ChevronUpDownIcon';
import SingleParam from '@/components/fields/SingleParam';
import BooleanParam from '@/components/fields/BooleanParam';
import { widgetMeta } from '@/constants';
import { formatVideoLength } from '@/constants/bunnyVideo';
import { YOUTUBE_VIDEO_CATEGORY } from '@/constants/youtubeVideo';
import { useImportedYouTubeVideos } from '@/hooks/useImportedYouTubeVideos';
import { brandConfigStore, sandboxTokenStore } from '@/stores/storykeep';
import type { FlatNode } from '@/types/compositorTypes';

interface YouTubeWidgetProps {
  node: FlatNode;
  onUpdate: (params: string[]) => void;
}

// A widget parameter can hold neither a line break nor the separator.
const sanitizeParam = (value: string): string => value.replace(/[\n\r|]/g, '');

const videoPickerStyles = `
  .youtube-video-item .youtube-video-indicator { display: none; }
  .youtube-video-item[data-state="checked"] .youtube-video-indicator { display: flex; }
  .youtube-video-item[data-highlighted] { background-color: #0891b2; color: #fff; }
  .youtube-video-item[data-highlighted] .youtube-video-indicator { color: #fff; }
  .youtube-video-item[data-highlighted] .youtube-video-detail { color: #fff; }
`;

function YouTubeWidget({ node, onUpdate }: YouTubeWidgetProps) {
  const params = node.codeHookParams || [];
  const embedCode = String(params[0] || '');
  const title = String(params[1] || '');

  const [isInitialized, setIsInitialized] = useState(false);

  // Get parameter metadata from the widgetMeta constant
  const widgetInfo = widgetMeta.youtube;

  // With YouTube connected and its videos area set up, the video is picked
  // from the imported videos. The sandbox editor is anonymous, so it keeps the
  // plain fields.
  const brandConfig = useStore(brandConfigStore);
  const sandboxToken = useStore(sandboxTokenStore);
  const hasYouTube =
    brandConfig?.HAS_YOUTUBE === true &&
    !!brandConfig?.KNOWN_RESOURCES?.[YOUTUBE_VIDEO_CATEGORY] &&
    !sandboxToken;
  const { videos, loaded, error } = useImportedYouTubeVideos(hasYouTube);
  // Entering the ID by hand instead of picking. Not stored: it is worked out
  // from the widget's video each time the editor opens.
  const [manualMode, setManualMode] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  useEffect(() => {
    setIsInitialized(true);
  }, []);

  // A widget whose video is not an imported one opens on the plain fields,
  // and so does a failed load. A new widget still holds the placeholder ID.
  useEffect(() => {
    if (!hasYouTube || !loaded) return;
    const storedId = String(node.codeHookParams?.[0] || '');
    const isUnset =
      storedId === '' || storedId === widgetInfo.parameters[0].defaultValue;
    setManualMode(
      error !== null ||
        (!isUnset && !videos.some((video) => video.videoId === storedId))
    );
  }, [hasYouTube, loaded, node.id]);

  const pickerCollection = useMemo(() => {
    const filtered =
      pickerQuery === ''
        ? videos
        : videos.filter((video) =>
            video.title.toLowerCase().includes(pickerQuery.toLowerCase())
          );
    return createListCollection({
      items: filtered,
      itemToValue: (item) => item.videoId,
      itemToString: (item) => item.title,
    });
  }, [videos, pickerQuery]);

  const handleEmbedCodeChange = (value: string) => {
    if (!isInitialized) return;
    onUpdate([value, title]);
  };

  const handleTitleChange = (value: string) => {
    if (!isInitialized) return;
    onUpdate([embedCode, value]);
  };

  const handleVideoPick = (pickedVideoId: string) => {
    if (!pickedVideoId || pickedVideoId === embedCode) return;
    const video = videos.find(
      (candidate) => candidate.videoId === pickedVideoId
    );
    if (!video) return;
    onUpdate([video.videoId, sanitizeParam(video.title)]);
  };

  const pickedVideo = videos.find((video) => video.videoId === embedCode);
  const showPicker = hasYouTube && !manualMode;

  return (
    <div className="space-y-4">
      {hasYouTube && (
        <BooleanParam
          label="Enter the video ID by hand"
          value={manualMode}
          onChange={setManualMode}
        />
      )}
      {hasYouTube && error && (
        <div className="mt-1 text-xs text-red-500">
          Could not load the imported videos: {error}
        </div>
      )}
      {showPicker ? (
        <div className="space-y-1">
          <label className="block text-sm text-gray-600">Video</label>
          {!loaded ? (
            <div className="text-sm text-gray-500">
              Loading imported videos...
            </div>
          ) : videos.length === 0 ? (
            <div className="text-sm text-gray-500">
              No YouTube videos have been imported yet. Import videos in the
              YouTube area of StoryKeep, or enter the video ID by hand.
            </div>
          ) : (
            <>
              <style>{videoPickerStyles}</style>
              <Combobox.Root
                collection={pickerCollection}
                value={pickedVideo ? [pickedVideo.videoId] : []}
                onValueChange={(details) =>
                  handleVideoPick(details.value[0] || '')
                }
                onInputValueChange={(details) =>
                  setPickerQuery(details.inputValue)
                }
                onOpenChange={(details) => {
                  if (details.open) setPickerQuery('');
                }}
              >
                <Combobox.Control className="relative mt-1">
                  <Combobox.Input
                    className="w-full rounded-md border-gray-300 py-1.5 pl-3 pr-10 shadow-sm"
                    placeholder="Select an imported video"
                    autoComplete="off"
                  />
                  <Combobox.Trigger className="absolute inset-y-0 right-0 flex items-center pr-2">
                    <ChevronUpDownIcon className="h-5 w-5 text-gray-400" />
                  </Combobox.Trigger>
                </Combobox.Control>
                <Portal>
                  <Combobox.Positioner
                    style={{ zIndex: 9010, minWidth: '250px' }}
                  >
                    <Combobox.Content className="max-h-60 w-full overflow-y-auto rounded-md bg-white shadow-lg">
                      {pickerCollection.items.length === 0 ? (
                        <div className="px-4 py-2 text-sm italic text-gray-500">
                          No videos found matching your search.
                        </div>
                      ) : (
                        pickerCollection.items.map((video) => (
                          <Combobox.Item
                            key={video.videoId}
                            item={video}
                            className="youtube-video-item relative cursor-pointer select-none py-2 pl-10 pr-4 text-gray-900"
                          >
                            <Combobox.ItemText>
                              <span className="block truncate">
                                {video.title}
                              </span>
                              <span className="youtube-video-detail block text-xs text-gray-500">
                                {formatVideoLength(video.durationSeconds)}
                                {video.isShort ? ' · Short' : ''}
                              </span>
                            </Combobox.ItemText>
                            <Combobox.ItemIndicator className="youtube-video-indicator absolute inset-y-0 left-0 flex items-center pl-3 text-cyan-600">
                              <CheckIcon className="h-5 w-5" />
                            </Combobox.ItemIndicator>
                          </Combobox.Item>
                        ))
                      )}
                    </Combobox.Content>
                  </Combobox.Positioner>
                </Portal>
              </Combobox.Root>
            </>
          )}
        </div>
      ) : (
        <SingleParam
          label={widgetInfo.parameters[0].label}
          value={embedCode}
          onChange={handleEmbedCodeChange}
        />
      )}
      <SingleParam
        label={widgetInfo.parameters[1].label}
        value={title}
        onChange={handleTitleChange}
      />

      {embedCode && (
        <div className="mt-4">
          <h4 className="mb-2 text-sm font-bold text-gray-700">Preview</h4>
          <div className="rounded bg-gray-100 p-2">
            <div className="text-xs text-gray-500">
              YouTube ID: <span className="font-mono">{embedCode}</span>
            </div>
            <div className="text-xs text-gray-500">
              Title: {title || '(No title)'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default YouTubeWidget;
